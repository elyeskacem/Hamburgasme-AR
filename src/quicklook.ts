import * as THREE from 'three'
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js'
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

/** Builds the layout as a USDZ file at true size, with its middle at the origin. */
export async function buildUsdz(layout: Placed[], showDimensions: boolean): Promise<Blob> {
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
    if (showDimensions) {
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
  scene.updateMatrixWorld(true)
  const data = await new USDZExporter().parseAsync(scene, { quickLookCompatible: true, maxTextureSize: 2048 })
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
