import * as THREE from 'three'
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js'
import { Dimensions, Tag, type InnerTags } from './dimensions'
import { POSTERS, posterTexture, type PosterId, type Size } from './panels'

/** One poster of a layout, in metres and radians on the table. */
export interface Placed {
  poster: PosterId
  size: Size
  standing: boolean
  x: number
  z: number
  yaw: number
  /** Size tags on the edges that face the middle of a table. */
  tags?: InnerTags
}

/** A bank card's size is the same everywhere: 8.56 x 5.40 cm. */
const CARD = { w: 0.0856, h: 0.054 }

/** A frame lying flat whose opening is exactly a bank card, so that a real one fits inside. */
function cardFrame(): THREE.Object3D {
  const line = 0.0025
  const lift = 0.001
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e51f27').convertSRGBToLinear(), roughness: 0.9 })
  const frame = new THREE.Group()
  const strip = (w: number, d: number, x: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, lift, d), paint)
    mesh.position.set(x, lift / 2, z)
    frame.add(mesh)
  }
  for (const side of [-1, 1]) {
    strip(CARD.w + 2 * line, line, 0, (side * (CARD.h + line)) / 2)
    strip(line, CARD.h, (side * (CARD.w + line)) / 2, 0)
  }

  const canvas = document.createElement('canvas')
  canvas.width = 911
  canvas.height = 130
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#e51f27'
  ctx.fillRect(0, 0, 911, 130)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 62px Poppins, system-ui, sans-serif'
  ctx.fillText('Bank card 8.56 × 5.40 cm', 455, 70)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const text = new THREE.Mesh(new THREE.PlaneGeometry(0.0911, 0.013), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }))
  text.rotation.x = -Math.PI / 2
  text.position.set(0, lift, CARD.h / 2 + line + 0.0065)
  frame.add(text)
  return frame
}

/** Moves every mesh's scale, turn and position into its points, so the file holds plain metres. */
function flatten(scene: THREE.Scene): THREE.Scene {
  scene.updateMatrixWorld(true)
  const flat = new THREE.Scene()
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) flat.add(new THREE.Mesh(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mesh.material))
  })
  flat.updateMatrixWorld(true)
  return flat
}

export interface UsdzOptions {
  /** Write the size on the edges. */
  dimensions: boolean
  /** Lay a bank-card frame in front, to check the size against a real one. */
  card?: boolean
  /** Outline a table of this size in metres around the posters in its corners. */
  table?: { long: number; short: number }
}

/** The table's edge between the corner posters, with its length written along it. The posters' own edges mark the corners. */
function tableOutline({ long, short }: { long: number; short: number }, poster: Size, tags: boolean): THREE.Object3D {
  const line = 0.004
  const lift = 0.002
  const w = poster.w / 100
  const h = poster.h / 100
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e51f27').convertSRGBToLinear(), roughness: 0.9 })
  const outline = new THREE.Group()
  const across = long - 2 * w
  const up = short - 2 * h
  const strip = (sx: number, sz: number, x: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, lift, sz), paint)
    mesh.position.set(x, lift / 2, z)
    outline.add(mesh)
  }
  for (const side of [-1, 1]) {
    if (across > 0.001) strip(across, line, 0, side * (short - line) * 0.5)
    if (up > 0.001) strip(line, up, side * (long - line) * 0.5, 0)
  }
  if (tags) {
    const text = Math.min(0.05, Math.max(0.015, long * 0.03))
    const write = (metres: number, free: number, turned: boolean) => {
      const tag = new Tag(true)
      tag.write(`${metres} m`)
      // Leaves space for the posters' own tags on both sides.
      if (text * tag.ratio + 4 * text > free) return
      tag.mesh.scale.set(text * tag.ratio, text, 1)
      tag.mesh.rotation.set(-Math.PI / 2, 0, turned ? Math.PI / 2 : 0)
      const inset = line + text * 0.75
      tag.mesh.position.set(turned ? -long / 2 + inset : 0, lift, turned ? 0 : short / 2 - inset)
      outline.add(tag.mesh)
    }
    write(long, across, false)
    write(short, up, true)
  }
  return outline
}

/** Builds the layout as a USDZ file at true size, with its middle at the origin. */
export async function buildUsdz(layout: Placed[], options: UsdzOptions): Promise<Blob> {
  const cx = layout.reduce((s, p) => s + p.x, 0) / layout.length
  const cz = layout.reduce((s, p) => s + p.z, 0) / layout.length
  const scene = new THREE.Scene()
  for (const p of layout) {
    const w = p.size.w / 100
    const h = p.size.h / 100
    const t = p.size.t / 100
    const map = (await posterTexture(p.poster)).clone()
    map.colorSpace = THREE.SRGBColorSpace
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, t),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(POSTERS[p.poster].side).convertSRGBToLinear(), roughness: 0.9 }),
    )
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }))
    face.position.z = t / 2 + 0.0003
    const tilt = new THREE.Group()
    tilt.add(body, face)
    if (options.dimensions) {
      const dimensions = new Dimensions(true)
      dimensions.set(p.size, p.standing, p.tags)
      tilt.add(dimensions.group)
    }
    tilt.rotation.x = p.standing ? 0 : -Math.PI / 2
    tilt.position.y = p.standing ? h / 2 : t / 2
    const root = new THREE.Group()
    root.add(tilt)
    root.position.set(p.x - cx, 0, p.z - cz)
    root.rotation.y = p.yaw
    scene.add(root)
  }
  if (options.card) {
    const front = Math.max(...layout.map((p) => p.z - cz + (p.standing ? p.size.t : p.size.h * 1.25) / 200))
    const card = cardFrame()
    card.position.z = front + 0.03 + CARD.h / 2
    scene.add(card)
  }
  if (options.table) scene.add(tableOutline(options.table, layout[0].size, options.dimensions))
  const data = await new USDZExporter().parseAsync(flatten(scene), { quickLookCompatible: true, maxTextureSize: 2048 })
  return new Blob([data as Uint8Array<ArrayBuffer>], { type: 'model/vnd.usdz+zip' })
}

/** Opens Apple's viewer. Scaling is off there, so the centimetres stay true. */
export function openQuickLook(usdz: Blob) {
  const url = URL.createObjectURL(usdz)
  const link = document.createElement('a')
  link.rel = 'ar'
  link.download = 'hamburgasme.usdz'
  link.href = `${url}#allowsContentScaling=0`
  // Safari only opens the viewer directly when the link holds an image.
  link.append(document.createElement('img'))
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
