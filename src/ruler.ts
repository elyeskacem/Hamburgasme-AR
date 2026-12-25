import * as THREE from 'three'
import type { Movable } from './gestures'

export type RulerId = 'card' | 'a4'

/** Everyday things whose size is a standard, in metres. */
export const RULERS: Record<RulerId, { name: string; w: number; h: number }> = {
  card: { name: 'Bank-size card', w: 0.0856, h: 0.054 },
  a4: { name: 'A4 sheet', w: 0.297, h: 0.21 },
}

/**
 * A frame lying on the table. The user fits it over the real object, and how much
 * it had to grow or shrink says how far off the engine's scale is.
 */
export class Ruler implements Movable {
  readonly root = new THREE.Group()
  readonly targets: THREE.Object3D[] = []
  factor = 1

  constructor(readonly id: RulerId) {
    const { w, h } = RULERS[id]
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: 0xe51f27, transparent: true, opacity: 0.22, depthTest: false }),
    )
    // The border lies just outside, so the object's own edge stays visible.
    const line = Math.min(w, h) * 0.035
    const shape = new THREE.Shape()
    const rect = (path: THREE.Path, x: number, y: number) => {
      path.moveTo(-x, -y)
      path.lineTo(x, -y)
      path.lineTo(x, y)
      path.lineTo(-x, y)
      path.closePath()
    }
    rect(shape, w / 2 + line, h / 2 + line)
    const hole = new THREE.Path()
    rect(hole, w / 2, h / 2)
    shape.holes.push(hole)
    const border = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color: 0xe51f27, depthTest: false }),
    )
    for (const mesh of [fill, border]) {
      mesh.rotation.x = -Math.PI / 2
      mesh.renderOrder = 10
      this.root.add(mesh)
    }
  }

  setFactor(factor: number) {
    this.factor = Math.min(20, Math.max(0.05, factor))
    this.root.scale.setScalar(this.factor)
  }

  beginPinch() {
    const start = this.factor
    return (f: number) => this.setFactor(start * f)
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      ;(mesh.material as THREE.Material | undefined)?.dispose()
    })
  }
}
