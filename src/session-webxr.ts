import * as THREE from 'three'
import { ARError, type Aim, type ARSession, type SessionEvents } from './session'

// The raw camera module is not in the standard DOM types yet.
type CameraView = XRView & { camera?: { width: number; height: number } }

export async function webxrSupported(): Promise<boolean> {
  try {
    return (await navigator.xr?.isSessionSupported('immersive-ar')) ?? false
  } catch {
    return false
  }
}

/** Android: the phone's own AR (ARCore), which finds the table and measures in metres. */
export async function startWebXR(overlay: HTMLElement, events: SessionEvents): Promise<ARSession> {
  let xr: XRSession
  try {
    xr = await navigator.xr!.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay'],
      optionalFeatures: ['camera-access'],
      domOverlay: { root: overlay },
    } as XRSessionInit)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotAllowedError') {
      throw new ARError('AR was not allowed.', 'camera')
    }
    throw new ARError('This phone could not start AR.', 'unsupported')
  }

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local')
  const scene = new THREE.Scene()
  const world = new THREE.Group() // WebXR already counts in metres
  scene.add(world)
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 50)

  let hitSource: XRHitTestSource | undefined
  try {
    await renderer.xr.setSession(xr)
    const viewer = await xr.requestReferenceSpace('viewer')
    hitSource = await xr.requestHitTestSource!({ space: viewer })
  } catch {
    await xr.end().catch(() => {})
    renderer.dispose()
    throw new ARError('This phone could not start AR.', 'unsupported')
  }

  const aimPoint = new THREE.Vector3()
  const up = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  let hasAim = false
  let ended = false
  let pending: { resolve(b: Blob | null): void; reject(e: unknown): void } | null = null

  const session: ARSession = {
    measured: true,
    camera,
    world,
    ready: false,
    aim: (): Aim => ({ point: hasAim ? aimPoint.clone() : null }),
    capture: () => new Promise((resolve, reject) => (pending = { resolve, reject })),
    stop: async () => {
      if (!ended) await xr.end().catch(() => {})
    },
  }

  xr.addEventListener('end', () => {
    ended = true
    pending?.resolve(null)
    pending = null
    hitSource?.cancel()
    renderer.setAnimationLoop(null)
    renderer.dispose()
    events.onEnd()
  })

  renderer.setAnimationLoop((_time, frame?: XRFrame) => {
    if (!frame) return
    const space = renderer.xr.getReferenceSpace()!
    hasAim = false
    for (const hit of frame.getHitTestResults(hitSource!)) {
      const pose = hit.getPose(space)
      if (!pose) continue
      matrix.fromArray(pose.transform.matrix)
      up.setFromMatrixColumn(matrix, 1)
      if (up.y < 0.85) continue // a wall or a slope, not a table
      aimPoint.setFromMatrixPosition(matrix)
      hasAim = true
      session.ready = true
      break
    }
    events.onFrame()
    renderer.render(scene, camera)

    if (pending) {
      const { resolve, reject } = pending
      pending = null
      try {
        const shot = drawPhoto(renderer, scene, frame, space)
        if (shot) shot.then(resolve, reject)
        else resolve(null)
      } catch (e) {
        reject(e)
      }
    }
  })

  return session
}

const PHOTO_LONG_SIDE = 1920

/** Draws the raw camera frame, then the posters over it, from the same viewpoint. */
function drawPhoto(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  frame: XRFrame,
  space: XRReferenceSpace,
): Promise<Blob> | null {
  const view = frame.getViewerPose(space)?.views.find((v) => (v as CameraView).camera) as CameraView | undefined
  if (!view?.camera) return null
  const cameraTexture = renderer.xr.getCameraTexture(view.camera as never) as THREE.Texture | undefined
  if (!cameraTexture) return null

  const k = Math.max(1, PHOTO_LONG_SIDE / Math.max(view.camera.width, view.camera.height))
  const width = Math.round(view.camera.width * k)
  const height = Math.round(view.camera.height * k)
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 })

  const photoCamera = new THREE.PerspectiveCamera()
  photoCamera.matrixAutoUpdate = false
  photoCamera.matrix.fromArray(view.transform.matrix)
  photoCamera.matrixWorldNeedsUpdate = true
  photoCamera.projectionMatrix.fromArray(view.projectionMatrix)
  photoCamera.projectionMatrixInverse.copy(photoCamera.projectionMatrix).invert()

  const background = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { feed: { value: cameraTexture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D feed; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(feed, vUv).rgb, 1.0); }',
      depthTest: false,
      depthWrite: false,
    }),
  )
  background.frustumCulled = false
  const backdrop = new THREE.Scene()
  backdrop.add(background)

  const previousTarget = renderer.getRenderTarget()
  const previousAutoClear = renderer.autoClear
  const pixels = new Uint8Array(width * height * 4)
  renderer.xr.enabled = false
  renderer.autoClear = false
  try {
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(backdrop, photoCamera)
    renderer.render(scene, photoCamera)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
  } finally {
    renderer.setRenderTarget(previousTarget)
    renderer.autoClear = previousAutoClear
    renderer.xr.enabled = true
    background.geometry.dispose()
    background.material.dispose()
    target.dispose()
  }
  return pixelsToJpeg(pixels, width, height)
}

function pixelsToJpeg(pixels: Uint8Array, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = new ImageData(width, height)
  const row = width * 4
  for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The photo could not be made.'))), 'image/jpeg', 0.93),
  )
}
