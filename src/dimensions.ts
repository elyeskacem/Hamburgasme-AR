import * as THREE from 'three'
import type { Dim, Size } from './panels'

const RED = '#e51f27'
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** A red tag with white text, redrawn only when the text changes. */
export class Tag {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.Material & { map: THREE.Texture | null }>
  /** Width divided by height. */
  ratio = 1
  private text = ''
  private readonly canvas = document.createElement('canvas')
  private readonly texture = new THREE.CanvasTexture(this.canvas)

  constructor(lit: boolean) {
    this.texture.anisotropy = 8
    if (lit) this.texture.colorSpace = THREE.SRGBColorSpace
    const material = lit
      ? new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.9 })
      : new THREE.MeshBasicMaterial({ map: this.texture })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  }

  write(text: string) {
    if (text === this.text) return
    this.text = text
    const ctx = this.canvas.getContext('2d')!
    const font = '700 72px Poppins, system-ui, sans-serif'
    ctx.font = font
    this.canvas.width = Math.ceil(ctx.measureText(text).width) + 48
    this.canvas.height = 104
    // Resizing a canvas resets it.
    ctx.font = font
    ctx.fillStyle = RED
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, this.canvas.width / 2, this.canvas.height / 2 + 5)
    this.ratio = this.canvas.width / this.canvas.height
    this.texture.dispose() // the size may have changed
    this.texture.needsUpdate = true
  }

  dispose() {
    this.texture.dispose()
  }
}

/** For a poster in the corner of a table: which side its height goes on, and how much space the tags may take, in metres. */
export interface InnerTags {
  side: 1 | -1
  roomAcross: number
  roomUp: number
}

/**
 * Width, height and thickness drawn along a poster's edges, like on a plan.
 * Lives in the poster's own space: x is width, y is height, z comes out of the print. Metres.
 */
export class Dimensions {
  readonly group = new THREE.Group()
  private readonly bars: THREE.Mesh[] = []
  private readonly tags: Record<Dim, Tag>

  /** `lit` is for Apple's viewer, which only knows lit materials. */
  constructor(lit = false) {
    const colour = new THREE.Color(RED)
    const paint = lit
      ? new THREE.MeshStandardMaterial({ color: colour.convertSRGBToLinear(), roughness: 0.9 })
      : new THREE.MeshBasicMaterial({ color: colour })
    const box = new THREE.BoxGeometry(1, 1, 1)
    for (let i = 0; i < 9; i++) this.bars.push(new THREE.Mesh(box, paint))
    this.tags = { w: new Tag(lit), h: new Tag(lit), t: new Tag(lit) }
    this.group.add(...this.bars, this.tags.w.mesh, this.tags.h.mesh, this.tags.t.mesh)
  }

  set(size: Size, standing: boolean, inner?: InnerTags) {
    const w = size.w / 100
    const h = size.h / 100
    const t = size.t / 100
    const text = clamp(Math.max(w, h) * 0.085, 0.009, 0.11)
    const gap = text * 0.35
    const line = text * 0.1
    const tick = text * 0.7
    const front = t / 2
    // A standing poster's bottom edge is on the table, so its width is written on top.
    const side = standing || inner ? 1 : -1

    const { w: wTag, h: hTag, t: tTag } = this.tags
    wTag.write(`${size.w} cm`)
    hTag.write(`${size.h} cm`)
    tTag.write(`${size.t} cm thick`)

    const bar = (i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      this.bars[i].position.set(x, y, z)
      this.bars[i].scale.set(sx, sy, sz)
    }
    const tag = (one: Tag, x: number, y: number) => {
      one.mesh.scale.set(text * one.ratio, text, 1)
      one.mesh.position.set(x, y, front + line)
    }

    const y = side * (h / 2 + gap + text / 2)
    bar(0, 0, y, front, w, line, line)
    bar(1, -w / 2 + line / 2, y, front, line, tick, line)
    bar(2, w / 2 - line / 2, y, front, line, tick, line)
    // On a small poster the tag would hide its line, so it moves outward.
    tag(wTag, 0, y + (text * wTag.ratio > w * 0.8 ? side * text * 1.1 : 0))

    const x = (inner?.side ?? 1) * (w / 2 + gap + text / 2)
    bar(3, x, 0, front, line, h, line)
    bar(4, x, -h / 2 + line / 2, front, tick, line, line)
    bar(5, x, h / 2, front, tick, line, line)
    tag(hTag, x + (text * hTag.ratio > h * 0.8 ? Math.sign(x) * text * 1.1 : 0), 0)
    hTag.mesh.rotation.z = Math.PI / 2

    const corner = (side * h) / 2
    bar(6, -x, corner, 0, line, line, t)
    bar(7, -x, corner, -t / 2 + line / 2, tick, line, line)
    bar(8, -x, corner, t / 2, tick, line, line)
    tag(tTag, -x - tick / 2 - gap - (text * tTag.ratio) / 2, corner)

    if (inner) {
      // Only what stays inside the table and off the other posters is kept.
      const deep = (one: Tag, along: number) => gap + text + (text * one.ratio > along * 0.8 ? text * 1.1 : 0)
      const keepW = deep(wTag, w) <= inner.roomUp
      const keepH = deep(hTag, h) <= inner.roomAcross
      this.group.remove(tTag.mesh, ...this.bars.slice(6))
      if (!keepW) this.group.remove(wTag.mesh, ...this.bars.slice(0, 3))
      if (!keepH) this.group.remove(hTag.mesh, ...this.bars.slice(3, 6))
    }
  }

  dispose() {
    for (const one of Object.values(this.tags)) one.dispose()
  }
}
