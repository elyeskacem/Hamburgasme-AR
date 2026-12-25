import * as THREE from 'three'
import { scaleFace, type Panel, type Size } from './panels'

interface Host {
  camera(): THREE.PerspectiveCamera | undefined
  panels(): Panel[]
  selected(): Panel | null
  select(panel: Panel | null): void
  changed(panel: Panel): void
}

const TAP_SLOP = 8
const MAX_REACH = 8

/** One finger picks and drags a poster along the table. Two fingers resize and turn it. */
export function attachGestures(stage: HTMLElement, host: Host) {
  const fingers = new Map<number, { x: number; y: number }>()
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const grab = new THREE.Vector3()
  let dragging: Panel | null = null
  let down: { x: number; y: number; moved: boolean; empty: boolean } | null = null
  let pinch: { panel: Panel; spread: number; angle: number; size: Size; yaw: number } | null = null

  const cast = (x: number, y: number): boolean => {
    const camera = host.camera()
    if (!camera) return false
    const box = stage.getBoundingClientRect()
    ndc.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2)
    ray.setFromCamera(ndc, camera)
    return true
  }

  const onTable = (panel: Panel): THREE.Vector3 | null => {
    plane.constant = -panel.root.position.y
    const p = ray.ray.intersectPlane(plane, hit)
    return p && p.distanceTo(ray.ray.origin) < MAX_REACH ? p : null
  }

  const startDrag = (panel: Panel, x: number, y: number) => {
    if (!cast(x, y)) return
    const p = onTable(panel)
    dragging = panel
    if (p) grab.copy(panel.root.position).sub(p)
    else grab.set(0, 0, 0)
  }

  const pair = () => {
    const [a, b] = [...fingers.values()]
    return { spread: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), angle: Math.atan2(b.y - a.y, b.x - a.x) }
  }

  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture?.(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 1) {
      if (!cast(e.clientX, e.clientY)) return
      const meshes = host.panels().flatMap((p) => [p.body, p.face])
      const panel = (ray.intersectObjects(meshes, false)[0]?.object.userData.panel as Panel) ?? null
      down = { x: e.clientX, y: e.clientY, moved: false, empty: !panel }
      if (panel) {
        host.select(panel)
        startDrag(panel, e.clientX, e.clientY)
      }
    } else if (fingers.size === 2) {
      dragging = null
      down = null
      const panel = host.selected()
      if (panel) pinch = { panel, ...pair(), size: { ...panel.size }, yaw: panel.root.rotation.y }
    }
  })

  stage.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId)
    if (!finger) return
    finger.x = e.clientX
    finger.y = e.clientY
    if (pinch && fingers.size === 2) {
      const now = pair()
      pinch.panel.setSize(scaleFace(pinch.size, now.spread / pinch.spread))
      // Fingers turning clockwise on screen turn the poster clockwise seen from above.
      pinch.panel.root.rotation.y = pinch.yaw - (now.angle - pinch.angle)
      host.changed(pinch.panel)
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
