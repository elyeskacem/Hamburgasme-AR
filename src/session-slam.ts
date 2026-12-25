import * as THREE from 'three'
import { ARError, type Aim, type ARSession, type SessionEvents } from './session'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    XR8?: any
    THREE?: any
  }
}

let engine: Promise<any> | undefined

/** Loads the 8th Wall engine from this site. Safe to call early and more than once. */
export function loadEngine(): Promise<any> {
  engine ??= new Promise((resolve, reject) => {
    window.THREE = THREE
    const script = document.createElement('script')
    script.src = new URL('./external/xr/xr.js', document.baseURI).href
    script.async = true
    script.dataset.preloadChunks = 'slam'
    script.onerror = () => {
      engine = undefined
      script.remove()
      reject(new ARError('The AR engine did not load. Check your connection and try again.', 'load'))
    }
    window.addEventListener('xrloaded', () => resolve(window.XR8), { once: true })
    document.head.append(script)
  })
  return engine
}

/** iPhone asks for motion access, and only straight after a tap. */
async function askForMotion(): Promise<void> {
  const ask = (DeviceMotionEvent as any)?.requestPermission
  if (typeof ask !== 'function') return
  let answer = 'denied'
  try {
    answer = await ask.call(DeviceMotionEvent)
  } catch {
    // Treated as a refusal below.
  }
  if (answer !== 'granted') throw new ARError('AR needs the motion sensors.', 'motion')
}

/** The engine starts by taking the phone to be this high above the table, until the scale is set. */
const GUESSED_HEIGHT = 0.4

/** A pause in the picture this long, in ms, can throw the engine's scale off. */
const LONG_GAP = 700

/** iPhone, and Android phones without ARCore: movement is worked out from the video. */
export async function startSlam(holder: HTMLElement, events: SessionEvents, simulated = false): Promise<ARSession> {
  // Must come first, while the tap still counts.
  if ('DeviceMotionEvent' in window) await askForMotion()
  const probe = document.createElement('canvas')
  if (!(probe.getContext('webgl2') ?? probe.getContext('webgl'))) {
    throw new ARError('This browser cannot draw 3D, which AR needs. Try Safari on iPhone or Chrome on Android.', 'unsupported')
  }
  const XR8 = await loadEngine()

  const canvas = document.createElement('canvas')
  canvas.className = 'camera'
  const fit = () => {
    const k = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(innerWidth * k)
    canvas.height = Math.round(innerHeight * k)
  }
  fit()
  holder.append(canvas)

  // Another app, a call or the share sheet: stop cleanly instead of losing track.
  const onVisibility = () => (document.hidden ? XR8.pause() : XR8.resume())

  let stopped = false
  const cleanUp = () => {
    if (stopped) return
    stopped = true
    window.removeEventListener('resize', fit)
    document.removeEventListener('visibilitychange', onVisibility)
    XR8.stop()
    XR8.clearCameraPipelineModules()
    canvas.remove()
  }

  return new Promise<ARSession>((resolve, reject) => {
    let started = false
    let lastFrame = 0
    const fail = (error: ARError) => {
      cleanUp()
      if (started) events.onEnd()
      else reject(error)
    }

    // The engine can also guess real scale from the motion sensors, but that is slow and
    // can be far off. Starting at once and fitting a real object (ruler.ts) is dependable.
    XR8.XrController.configure({ scale: 'responsive', enableLighting: false })
    XR8.Threejs.configure({ renderCameraTexture: false })
    XR8.CanvasScreenshot.configure({ maxDimension: 4096, jpgCompression: 93 })
    XR8.addCameraPipelineModules([
      XR8.GlTextureRenderer.pipelineModule(),
      XR8.Threejs.pipelineModule(),
      XR8.XrController.pipelineModule(),
      XR8.CanvasScreenshot.pipelineModule(),
      {
        name: 'hamburgasme',
        onStart: () => {
          const { scene, camera, renderer } = XR8.Threejs.xrScene()
          renderer.outputColorSpace = THREE.LinearSRGBColorSpace
          camera.position.set(0, GUESSED_HEIGHT, 0)
          XR8.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion })
          const session = makeSession(XR8, scene, camera, cleanUp)
          current = session
          window.addEventListener('resize', fit)
          document.addEventListener('visibilitychange', onVisibility)
          started = true
          resolve(session)
        },
        onUpdate: ({ processCpuResult }: any) => {
          const reality = processCpuResult?.reality
          if (!reality || !current) return
          const now = performance.now()
          if (lastFrame && now - lastFrame > LONG_GAP) events.onInterrupted()
          lastFrame = now
          if (reality.trackingStatus === 'NORMAL') current.ready = true
          else if (reality.trackingReason === 'INITIALIZING') current.ready = false
          current.camera.updateMatrixWorld(true)
          events.onFrame()
        },
        onCameraStatusChange: ({ status }: any) => {
          if (status === 'failed') fail(new ARError('The camera did not start.', 'camera'))
        },
        onException: (error: unknown) => {
          console.error(error)
          const e = error as Error | undefined
          const where = simulated ? ` ${e?.stack ?? ''}`.slice(0, 900) : ''
          fail(new ARError(`AR stopped working on this phone. Details: ${e?.message ?? String(error)}${where}`, 'other'))
        },
      },
    ])
    let current: ARSession | undefined
    XR8.run({ canvas, allowedDevices: XR8.XrConfig.device().MOBILE })
  })
}

function makeSession(XR8: any, scene: THREE.Scene, camera: THREE.PerspectiveCamera, cleanUp: () => void): ARSession {
  // The engine keeps the flat surface it sees best, here the table, at height 0.
  const table = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const ray = new THREE.Raycaster()
  const middle = new THREE.Vector2(0, 0)
  const point = new THREE.Vector3()
  const world = new THREE.Group()
  scene.add(world)
  const session: ARSession = {
    measured: false,
    camera,
    world,
    ready: false,
    aim: (): Aim => {
      if (!session.ready) return { point: null }
      ray.setFromCamera(middle, camera)
      const hit = ray.ray.intersectPlane(table, point)
      return { point: hit && hit.distanceTo(ray.ray.origin) < 6 * world.scale.x ? hit.clone() : null }
    },
    capture: async () => {
      const base64: string = await XR8.CanvasScreenshot.takeScreenshot()
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      return new Blob([bytes], { type: 'image/jpeg' })
    },
    stop: async () => cleanUp(),
  }
  return session
}
