import * as THREE from 'three'
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js'
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'three/examples/jsm/libs/fflate.module.js'
import { Dimensions } from './dimensions'
import { POSTERS, posterTexture, type PosterId, type Size } from './panels'

/** One poster of a layout, in metres and radians on the table. */
export interface Placed {
  poster: PosterId
  size: Size
  standing: boolean
  x: number
  z: number
  yaw: number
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
}

/** The layout at true size in plain metres, with its middle at the origin. */
async function buildScene(layout: Placed[], options: UsdzOptions): Promise<THREE.Scene> {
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
      dimensions.set(p.size, p.standing)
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
  return flatten(scene)
}

const exportScene = (scene: THREE.Scene, includeAnchoringProperties = true) =>
  new USDZExporter().parseAsync(scene, { quickLookCompatible: true, maxTextureSize: 2048, includeAnchoringProperties })

const usdzBlob = (data: Uint8Array) => new Blob([data as Uint8Array<ArrayBuffer>], { type: 'model/vnd.usdz+zip' })

/** Builds the layout as a USDZ file. */
export async function buildUsdz(layout: Placed[], options: UsdzOptions): Promise<Blob> {
  return usdzBlob(await exportScene(await buildScene(layout, options)))
}

/** Packs files the way USDZ asks for: not compressed, each file's data starting on a multiple of 64 bytes. */
function pack(files: [name: string, data: Uint8Array][]): Uint8Array {
  const entries: Zippable = {}
  let at = 0
  for (const [name, data] of files) {
    // A local header is 30 bytes, then the name, then an extra field with a 4-byte header.
    const start = at + 30 + strToU8(name).length + 4
    const padding = (64 - (start % 64)) % 64
    entries[name] = [data as Uint8Array<ArrayBuffer>, { level: 0, extra: { 0x1986: new Uint8Array(padding) } }]
    at = start + padding + data.length
  }
  return zipSync(entries, { level: 0 })
}

/** A scene as a plain model that another file can hold. */
async function buildPart(scene: THREE.Scene): Promise<Uint8Array> {
  const files = unzipSync(await exportScene(scene, false))
  const model = 'model.usda'
  const usda = strFromU8(files[model])
    // Only the outer file is a scene; viewers don't support scenes inside scenes.
    .replace(/^\s*(kind = "sceneLibrary"|(string )?sceneName = .*|bool preliminary_collidesWithEnvironment = .*)\n/gm, '')
    // A file that refers to this one only gets what is inside "Root", so the materials move in there.
    .replace(/\n}\s*\ndef "Materials"/, '\n\ndef "Materials"')
    .replaceAll('</Materials/', '</Root/Materials/')
  // The first file in the package is the one that viewers open.
  return pack([[model, strToU8(`${usda.trimEnd()}\n}\n`)], ...Object.entries(files).filter(([name]) => name !== model)])
}

/**
 * Two ways to pack posters so that Apple's viewer may let each one be moved alone.
 * - `library`: what Apple's own usdzcreateassetlib tool writes. The list of files is in the
 *   layer data, and a variant set shows one model to viewers that don't know the list.
 * - `list`: the same list, but both posters are simply in the scene. Newer viewers show a
 *   variant set as a choice between models, and this file gives them nothing to choose.
 */
export type SeparateKind = 'library' | 'list'

/** Puts one of each poster in a file, lying flat, all at the same size. */
export async function buildSeparateUsdz(posters: PosterId[], size: Size, kind: SeparateKind, dimensions: boolean): Promise<Blob> {
  const parts: [string, Uint8Array][] = []
  const layout: { poster: PosterId; x: number }[] = []
  let right = 0
  for (const poster of posters) {
    const scene = await buildScene([{ poster, size, standing: false, x: 0, z: 0, yaw: 0 }], { dimensions })
    const { min, max } = new THREE.Box3().setFromObject(scene)
    // Side by side with the size tags included, 4 cm apart.
    const x = right - min.x
    right = x + max.x + 0.04
    layout.push({ poster, x })
    parts.push([`${poster}.usdz`, await buildPart(scene)])
  }
  const middle = (right - 0.04) / 2
  const head = `#usda 1.0
(
    customLayerData = {
        asset[] assetLibrary = [${parts.map(([name]) => `@${name}@`).join(', ')}]
    }
    defaultPrim = "Object"
    metersPerUnit = 1
    upAxis = "Y"
)
`
  const usda =
    kind === 'library'
      ? `${head}
def Xform "Object" (
    variants = {
        string Assets = "${layout[0].poster}"
    }
    prepend variantSets = "Assets"
)
{
    variantSet "Assets" = {
${layout.map((p) => `        "${p.poster}" (
            prepend references = @${p.poster}.usdz@
        ) {
        }`).join('\n')}
    }
}
`
      : `${head}
def Xform "Object"
{
${layout
  .map(
    (p) => `    def Xform "${p.poster}" (
        prepend references = @${p.poster}.usdz@
    )
    {
        double3 xformOp:translate = (${(p.x - middle).toFixed(4)}, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate"]
    }`,
  )
  .join('\n')}
}
`
  return usdzBlob(pack([['posters.usda', strToU8(usda)], ...parts]))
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
