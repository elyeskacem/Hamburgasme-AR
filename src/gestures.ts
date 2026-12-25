import * as THREE from 'three'

/** Something on the table that fingers can move, resize and turn. Positions are in metres. */
export interface Movable {
  readonly root: THREE.Object3D
  /** What a finger has to touch to pick it up. */
  readonly targets: THREE.Object3D[]
  /** Starts a pinch; the returned function gets how far the fingers have spread since. */
  beginPinch(): (factor: number) => void
}

interface Host<T extends Movable> {
  camera(): THREE.PerspectiveCamera | undefined
  /** Scene units in one metre. */
  unit(): number
  items(): T[]
  selected(): T | null
  select(item: T | null): void
  changed(item: T): void
  /** When set, one finger anywhere moves this and nothing can be picked. */
  only(): T | null
}

const TAP_SLOP = 8
const MAX_REACH = 8

/** One finger picks and drags along the table. Two fingers resize and turn. */
export function attachGestures<T extends Movable>(stage: HTMLElement, host: Host<T>) {
  const fingers = new Map<number, { x: number; y: number }>()
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const grab = new THREE.Vector3()
  let dragging: T | null = null
  let down: { x: number; y: number; moved: boolean; empty: boolean } | null = null
  let pinch: { item: T; spread: number; angle: number; resize: (f: number) => void; yaw: number } | null = null

  const cast = (x: number, y: number): boolean => {
    const camera = host.camera()
    if (!camera) return false
    const box = stage.getBoundingClientRect()
    ndc.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2)
    ray.setFromCamera(ndc, camera)
    return true
  }

  /** Where the finger's ray meets the table, in metres. */
  const onTable = (item: T): THREE.Vector3 | null => {
    const unit = host.unit()
    plane.constant = -item.root.position.y * unit
    const p = ray.ray.intersectPlane(plane, hit)
    if (!p || p.distanceTo(ray.ray.origin) > MAX_REACH * unit) return null
    return p.divideScalar(unit)
  }

  const startDrag = (item: T) => {
    const p = onTable(item)
    dragging = item
    if (p) grab.copy(item.root.position).sub(p)
    else grab.set(0, 0, 0)
  }

  const pair = () => {
    const [a, b] = [...fingers.values()]
    return { spread: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), angle: Math.atan2(b.y - a.y, b.x - a.x) }
  }

  const pick = (): T | null => {
    const owners = new Map<THREE.Object3D, T>()
    for (const item of host.items()) for (const t of item.targets) owners.set(t, item)
    const first = ray.intersectObjects([...owners.keys()], false)[0]
    return first ? owners.get(first.object)! : null
  }

  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture?.(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 1) {
      if (!cast(e.clientX, e.clientY)) return
      const item = host.only() ?? pick()
      down = { x: e.clientX, y: e.clientY, moved: false, empty: !item }
      if (item) {
        if (!host.only()) host.select(item)
        startDrag(item)
      }
    } else if (fingers.size === 2) {
      dragging = null
      down = null
      const item = host.only() ?? host.selected()
      if (item) pinch = { item, ...pair(), resize: item.beginPinch(), yaw: item.root.rotation.y }
    }
  })

  stage.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId)
    if (!finger) return
    finger.x = e.clientX
    finger.y = e.clientY
    if (pinch && fingers.size === 2) {
      const now = pair()
      pinch.resize(now.spread / pinch.spread)
      // Fingers turning clockwise on screen turn the item clockwise seen from above.
      pinch.item.root.rotation.y = pinch.yaw - (now.angle - pinch.angle)
      host.changed(pinch.item)
      return
    }
    if (!down) return
    if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_SLOP) return
    down.moved = true
    if (dragging && cast(e.clientX, e.clientY)) {
      const p = onTable(dragging)
      if (p) {
        dragging.root.position.set(p.x + grab.x, dragging.root.position.y, p.z + grab.z)
        host.changed(dragging)
      }
    }
  })

  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return
    if (e.type === 'pointerup' && down && !down.moved && down.empty) host.select(null)
    // The finger that stays after a pinch does nothing until it is lifted.
    pinch = null
    dragging = null
    down = null
  }
  stage.addEventListener('pointerup', lift)
  stage.addEventListener('pointercancel', lift)

  return {
    reset() {
      fingers.clear()
      pinch = dragging = down = null
    },
  }
}
