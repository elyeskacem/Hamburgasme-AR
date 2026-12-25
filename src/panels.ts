import * as THREE from 'three'
import { Dimensions } from './dimensions'
import type { Movable } from './gestures'

export type PosterId = 'menu' | 'game'

/** Width, height and thickness in centimetres. */
export interface Size {
  w: number
  h: number
  t: number
  /** Exact width / height. Locked resizing works from this, so rounding never adds up. */
  ratio: number
}

export const POSTERS: Record<PosterId, { name: string; image: string; thumb: string; side: number }> = {
  menu: { name: 'Menu', image: './posters/menu.webp', thumb: './posters/menu-thumb.webp', side: 0x3a332c },
  game: { name: 'Game', image: './posters/game.webp', thumb: './posters/game-thumb.webp', side: 0xc87516 },
}

export const POSTER_IDS = Object.keys(POSTERS) as PosterId[]

/** The artwork is 2480 x 3307 px, which is 21 x 28 cm at 300 dpi. */
export const DEFAULT_SIZE: Size = { w: 21, h: 28, t: 0.5, ratio: 21 / 28 }

export type Dim = 'w' | 'h' | 't'

export const LIMITS: Record<Dim, { min: number; max: number; step: number }> = {
  w: { min: 3, max: 200, step: 0.5 },
  h: { min: 3, max: 200, step: 0.5 },
  t: { min: 0.1, max: 30, step: 0.1 },
}

const round1 = (n: number) => Math.round(n * 10) / 10

export function clampDim(key: Dim, value: number): number {
  const { min, max } = LIMITS[key]
  return round1(Math.min(max, Math.max(min, value)))
}

/** Sets one side and works the other out from the exact proportions, both inside their limits. */
export function resizeLocked(size: Size, key: 'w' | 'h', value: number): Size {
  const { ratio, t } = size
  if (key === 'w') {
    const w = Math.min(LIMITS.w.max, LIMITS.h.max * ratio, Math.max(LIMITS.w.min, LIMITS.h.min * ratio, value))
    return { w: round1(w), h: round1(round1(w) / ratio), t, ratio }
  }
  const h = Math.min(LIMITS.h.max, LIMITS.w.max / ratio, Math.max(LIMITS.h.min, LIMITS.w.min / ratio, value))
  return { w: round1(round1(h) * ratio), h: round1(h), t, ratio }
}

/** Scales width and height together. */
export const scaleFace = (size: Size, factor: number): Size => resizeLocked(size, 'w', size.w * factor)

// Colours go straight from the artwork to the screen with no conversion.
THREE.ColorManagement.enabled = false

const loader = new THREE.TextureLoader()
const textures = new Map<PosterId, Promise<THREE.Texture>>()

export function posterTexture(id: PosterId): Promise<THREE.Texture> {
  let texture = textures.get(id)
  if (!texture) {
    texture = loader.loadAsync(POSTERS[id].image).then((t) => {
      t.anisotropy = 8
      return t
    })
    texture.catch(() => textures.delete(id))
    textures.set(id, texture)
  }
  return texture
}

let shadowTexture: THREE.Texture | undefined

function softShadow(): THREE.Texture {
  if (shadowTexture) return shadowTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.filter = 'blur(9px)'
  ctx.fillStyle = '#000'
  ctx.fillRect(20, 20, 88, 88)
  shadowTexture = new THREE.CanvasTexture(canvas)
  return shadowTexture
}

const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k)

/**
 * One poster in the scene: a solid panel standing on, or lying on, the table.
 * `root` sits on the table surface; everything else hangs off it. Units: metres,
 * whatever the engine's own scale is, because its parent is `ARSession.world`.
 */
export class Panel implements Movable {
  readonly root = new THREE.Group()
  readonly tilt = new THREE.Group()
  readonly body: THREE.Mesh
  readonly face: THREE.Mesh
  private readonly shadow: THREE.Mesh
  private readonly outline: THREE.LineSegments
  private readonly dimensions = new Dimensions()
  readonly targets: THREE.Object3D[]
  size: Size
  standing = false

  constructor(readonly poster: PosterId, texture: THREE.Texture, size: Size) {
    this.size = { ...size }
    const side = POSTERS[poster].side
    // Unlit, but each side has its own tone so the thickness is easy to see.
    const sides = [0.85, 0.85, 1.15, 0.65, 0.75, 0.75].map((k) => new THREE.MeshBasicMaterial({ color: shade(side, k) }))
    this.body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sides)
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture }))
    this.outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.body.geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    )
    this.outline.visible = false
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, opacity: 0.45, depthWrite: false }),
    )
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.renderOrder = -1
    this.targets = [this.body, this.face]
    this.tilt.add(this.body, this.face, this.outline, this.dimensions.group)
    this.root.add(this.tilt, this.shadow)
    this.layout()
  }

  setSize(size: Size) {
    this.size = { ...size }
    this.layout()
  }

  setStanding(standing: boolean) {
    this.standing = standing
    this.layout()
  }

  beginPinch() {
    const start = { ...this.size }
    return (f: number) => this.setSize(scaleFace(start, f))
  }

  setSelected(selected: boolean) {
    this.outline.visible = selected
  }

  showDimensions(show: boolean) {
    this.dimensions.group.visible = show
  }

  /** Where the distance is measured to: the middle of the printed side. */
  centre(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true)
    return this.face.getWorldPosition(target)
  }

  /** Where the distance label goes: past the top edge, clear of the QR code and of the width. */
  labelSpot(target: THREE.Vector3): THREE.Vector3 {
    return this.face.localToWorld(target.set(0, this.standing && this.dimensions.group.visible ? 0.68 : 0.5, 0))
  }

  private layout() {
    const w = this.size.w / 100
    const h = this.size.h / 100
    const t = this.size.t / 100
    this.body.scale.set(w, h, t)
    this.outline.scale.set(w, h, t)
    this.face.scale.set(w, h, 1)
    this.face.position.z = t / 2 + 0.0003
    // Flat: printed side up, resting on its back. Standing: on its bottom edge.
    this.tilt.rotation.x = this.standing ? 0 : -Math.PI / 2
    this.tilt.position.y = this.standing ? h / 2 : t / 2
    this.dimensions.set(this.size, this.standing)
    this.shadow.scale.set(w * 1.45 + 0.01, (this.standing ? t : h) * 1.45 + 0.01, 1)
    this.shadow.position.y = 0.0005
  }

  dispose() {
    this.dimensions.dispose()
    this.root.removeFromParent()
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      const m = mesh.material
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose())
    })
  }
}
