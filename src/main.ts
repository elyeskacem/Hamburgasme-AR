import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-700.css'
import './style.css'
import * as THREE from 'three'
import { attachGestures } from './gestures'
import { DEFAULT_SIZE, Panel, POSTERS, POSTER_IDS, posterTexture, type PosterId, type Size } from './panels'
import { isIOS, makePhoto, savePhoto, type Photo } from './photos'
import { posterPreview } from './preview'
import type { Placed, UsdzOptions } from './quicklook'
import { cornerLayout, drawTable, tableControls, tooSmall, type Table } from './table'
import { Ruler, RULERS, type RulerId } from './ruler'
import { ARError, type ARSession } from './session'
import { loadEngine, startSlam } from './session-slam'
import { startWebXR, webxrSupported } from './session-webxr'
import { repeatWhileHeld, sizeControls } from './size-controls'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const ui = {
  home: $('home'), ar: $('ar'), view: $('view'), stage: $('stage'), labels: $('labels'), reticle: $('reticle'),
  start: $<HTMLButtonElement>('start'), startHint: $('start-hint'), quicklook: $<HTMLButtonElement>('quicklook'),
  quicklookAll: $<HTMLButtonElement>('quicklook-all'), quicklookCheck: $<HTMLButtonElement>('quicklook-check'), quicklookHint: $('quicklook-hint'),
  table: $('table'), tableDrawing: $('table-drawing'), tableHint: $('table-hint'), tableOpen: $<HTMLButtonElement>('table-open'), showDims: $<HTMLInputElement>('show-dims'),
  distance: $('distance'), distanceTo: $('distance-to'), coach: $('coach'), toast: $('toast'),
  add: $('add'), edit: $('edit'), place: $<HTMLButtonElement>('place'), stand: $('stand'), credit: $('credit'),
  scale: $('scale'), rescale: $('rescale'), rulerPicker: $('ruler-picker'), rulerDone: $<HTMLButtonElement>('ruler-done'),
  preview: $('preview'), previewImage: $<HTMLImageElement>('preview-image'), shutter: $<HTMLButtonElement>('shutter'),
  gallery: $('gallery'), galleryList: $('gallery-list'),
}

let session: ARSession | null = null
let poster: PosterId = 'menu'
let nextSize: Size = { ...DEFAULT_SIZE }
/** The placed poster that was touched last; the start screen takes over its size. */
let lastTouched: Panel | null = null
let panels: Panel[] = []
let selected: Panel | null = null
let lastLayout: Placed[] = []
let ruler: Ruler | null = null
let rulerId: RulerId = 'card'
/** False while distances rest on a guess. */
let scaleKnown = false
let preview: Photo | null = null
const labels = new Map<Panel, HTMLSpanElement>()

/** iPhone and iPad can hand a model to Apple's own AR viewer. */
const quickLookSupported = document.createElement('a').relList.supports?.('ar') ?? false

// ---------------------------------------------------------------- choosing

const pickers = [$('home-picker'), $('ar-picker')]
for (const holder of pickers) {
  for (const id of POSTER_IDS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('role', 'radio')
    button.dataset.poster = id
    const image = document.createElement('img')
    image.src = POSTERS[id].thumb
    image.alt = ''
    const name = document.createElement('span')
    name.textContent = POSTERS[id].name
    button.append(image, name)
    button.addEventListener('click', () => choose(id))
    holder.append(button)
  }
}

function choose(id: PosterId) {
  poster = id
  for (const holder of pickers) {
    for (const b of holder.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.poster === id))
  }
  ui.place.textContent = `Place ${POSTERS[id].name}`
  paintHome()
}

const homePreview = posterPreview($('poster-preview'))

/** Everything on the start screen that shows the chosen poster or its size. */
function paintHome() {
  homePreview.show(poster, nextSize)
  paintQuickLook()
}

const homeSize = sizeControls($('home-size'), (size) => {
  nextSize = size
  paintHome()
})
const editSize = sizeControls($('edit-size'), (size) => selected?.setSize(size))

// ---------------------------------------------------------------- starting and stopping

const simulated = new URLSearchParams(location.search).has('sim')
let canWebXR = false
void webxrSupported().then(async (yes) => {
  canWebXR = yes && !simulated
  if (simulated) (await import('./sim')).pretendToBeAPhone()
  // Fetch the engine early, so the camera opens quickly after the tap.
  if (!canWebXR && isPhone()) loadEngine().catch(() => {})
})

function isPhone() {
  return simulated || isIOS() || /Android/i.test(navigator.userAgent)
}

if (!isPhone()) ui.startHint.textContent = 'AR needs a phone. Open this page on an iPhone to place posters with the camera, or to see this one in Apple AR at this size.'

ui.start.addEventListener('click', async () => {
  if (session || ui.start.disabled) return
  ui.start.disabled = true
  ui.startHint.textContent = ''
  ui.start.textContent = 'Opening the camera…'
  document.body.style.overflow = 'hidden'
  ui.home.hidden = true
  ui.ar.hidden = false
  ui.ar.classList.toggle('video', !canWebXR)
  setText(ui.coach, 'Opening the camera…')
  ui.coach.hidden = false
  ui.place.disabled = true
  select(null)
  const events = { onFrame, onInterrupted, onEnd: leave }
  try {
    if (canWebXR) {
      try {
        session = await startWebXR(ui.ar, events)
      } catch (e) {
        // A refusal is a refusal. Any other failure can still use the video engine.
        if (e instanceof ARError && e.kind === 'camera') throw e
        ui.ar.classList.add('video')
        session = await startSlam(ui.view, events, simulated)
      }
    } else {
      session = await startSlam(ui.view, events, simulated)
    }
    ui.ar.classList.toggle('video', !session.measured)
    ui.credit.hidden = session.measured
    scaleKnown = session.measured
    if (!session.measured) startScale()
    for (const id of POSTER_IDS) void posterTexture(id)
  } catch (e) {
    ui.ar.hidden = true
    ui.home.hidden = false
    document.body.style.overflow = ''
    ui.startHint.textContent = explain(e)
  } finally {
    ui.start.disabled = false
    ui.start.textContent = 'Open the AR camera'
  }
})

function explain(e: unknown): string {
  if (!(e instanceof ARError)) {
    console.error(e)
    return 'AR could not start. Reload the page and try again.'
  }
  if (e.kind === 'camera') {
    return isIOS()
      ? 'The camera did not open. Allow the camera for this site in the browser’s website settings, then try again.'
      : 'The camera did not open. Allow the camera for this site from the icon next to the address, then try again.'
  }
  if (e.kind === 'motion') return 'AR needs the motion sensors. Close this page, open it again and choose Allow.'
  return e.message
}

$('exit').addEventListener('click', () => {
  // Still opening: there is nothing to stop yet, so start afresh.
  if (!session) return location.reload()
  void session.stop()
  leave()
})

/** Back to the start screen, whoever ended the session. */
function leave() {
  if (!session) return
  session = null
  if (panels.length) {
    lastLayout = panels.map((p) => ({
      poster: p.poster, size: { ...p.size }, standing: p.standing,
      x: p.root.position.x, z: p.root.position.z, yaw: p.root.rotation.y,
    }))
  }
  // The size set in the camera is what Apple AR and the next poster should use.
  const from = lastTouched ?? panels.at(-1)
  if (from) {
    nextSize = { ...from.size }
    homeSize.set(nextSize)
    choose(from.poster)
  }
  lastTouched = null
  for (const p of panels) p.dispose()
  endScale()
  panels = []
  selected = null
  labels.clear()
  ui.labels.replaceChildren()
  gestures.reset()
  ui.ar.classList.remove('clean')
  ui.preview.hidden = true
  ui.ar.hidden = true
  ui.home.hidden = false
  document.body.style.overflow = ''
  paintHome()
}

// ---------------------------------------------------------------- every frame

const cameraAt = new THREE.Vector3()
const spot = new THREE.Vector3()

/** Scene units in one metre. */
const unit = () => session?.world.scale.x ?? 1

/** Text for a distance in scene units. */
const cm = (distance: number) => `${scaleKnown ? '' : '≈ '}${Math.round((distance / unit()) * 100)} cm`

function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text
}

function onFrame() {
  if (!session) return
  const { camera } = session
  cameraAt.setFromMatrixPosition(camera.matrixWorld)
  const { point } = session.aim()

  ui.reticle.classList.toggle('on', !!point)
  ui.reticle.hidden = !!selected || !!ruler
  ui.place.disabled = !point
  if (ruler && !ruler.root.parent && point) dropRuler(ruler, point)
  ui.rulerDone.disabled = !ruler?.root.parent

  if (selected) {
    setText(ui.distance, cm(selected.centre(spot).distanceTo(cameraAt)))
    setText(ui.distanceTo, `to this ${POSTERS[selected.poster].name} poster`)
  } else {
    setText(ui.distance, point ? cm(point.distanceTo(cameraAt)) : '–')
    setText(ui.distanceTo, 'to the table')
  }

  const coach = !session.ready
    ? session.measured
      ? 'Point at the table and move the phone slowly.'
      : 'Fill the screen with the table and move the phone slowly.'
    : ruler?.root.parent
      ? `Lay a ${RULERS[ruler.id].name.replace('Bank', 'bank')} flat on the table. Drag, pinch and twist the red frame until it fits.`
    : !point && !selected
      ? 'Point the circle at the table.'
      : ''
  ui.coach.hidden = !coach
  if (coach) setText(ui.coach, coach)

  for (const p of panels) {
    const label = labels.get(p)!
    const away = p.centre(spot).distanceTo(cameraAt)
    p.labelSpot(spot).project(camera)
    const visible = spot.z > -1 && spot.z < 1 && Math.abs(spot.x) < 1.1 && Math.abs(spot.y) < 1.1
    label.hidden = !visible
    if (!visible) continue
    setText(label, `${cm(away)} away`)
    const x = ((spot.x + 1) / 2) * ui.labels.clientWidth
    const y = ((1 - spot.y) / 2) * ui.labels.clientHeight
    label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
  }
}

// ---------------------------------------------------------------- placing and editing

ui.place.addEventListener('click', async () => {
  const here = session
  const point = here?.aim().point
  if (!here || !point) return
  const id = poster
  let texture: THREE.Texture
  try {
    texture = await posterTexture(id)
  } catch {
    return toast('The poster did not load. Check your connection.')
  }
  if (session !== here) return
  const panel = new Panel(id, texture, nextSize)
  panel.showDimensions(ui.showDims.checked)
  panel.root.position.copy(point).divideScalar(unit())
  // A hair higher each time, so overlapping posters don't flicker.
  panel.root.position.y += panels.length * 0.0004
  // Turned so that it reads the right way up from where the phone is.
  cameraAt.setFromMatrixPosition(here.camera.matrixWorld)
  panel.root.rotation.y = Math.atan2(cameraAt.x - point.x, cameraAt.z - point.z)
  here.world.add(panel.root)
  panels.push(panel)
  const label = document.createElement('span')
  labels.set(panel, label)
  ui.labels.append(label)
  if (panels.length === 1) toast('Drag to move it. Pinch to resize, twist to turn.')
})

function select(panel: Panel | null) {
  selected = panel
  for (const p of panels) {
    p.setSelected(p === panel)
    labels.get(p)?.classList.toggle('on', p === panel)
  }
  ui.edit.hidden = !panel
  ui.add.hidden = !!panel || !!ruler
  ui.rescale.hidden = ui.add.hidden || !session || session.measured
  if (panel) {
    lastTouched = panel
    editSize.set(panel.size)
    paintStand()
  }
}

function paintStand() {
  ui.stand.textContent = selected?.standing ? 'Lay flat' : 'Stand up'
}

ui.stand.addEventListener('click', () => {
  selected?.setStanding(!selected.standing)
  paintStand()
})

$('all').addEventListener('click', () => {
  if (!selected) return
  nextSize = { ...selected.size }
  homeSize.set(nextSize)
  for (const p of panels) p.setSize(nextSize)
  const { w, h, t } = nextSize
  toast(`Every poster is now ${w} × ${h} × ${t} cm.`)
})

$('remove').addEventListener('click', () => {
  if (!selected) return
  const gone = selected
  lastTouched = null
  select(null)
  panels = panels.filter((p) => p !== gone)
  labels.get(gone)?.remove()
  labels.delete(gone)
  gone.dispose()
})

$('done').addEventListener('click', () => select(null))

const gestures = attachGestures<Panel | Ruler>(ui.stage, {
  camera: () => session?.camera,
  unit,
  items: () => panels,
  only: () => ruler,
  selected: () => selected,
  select: (item) => {
    if (ruler || ui.ar.classList.contains('clean')) return
    select(item instanceof Panel ? item : null)
  },
  changed: (item) => {
    if (item instanceof Panel && item === selected) editSize.set(item.size)
  },
})

// ---------------------------------------------------------------- setting the scale

for (const id of Object.keys(RULERS) as RulerId[]) {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('role', 'radio')
  button.dataset.ruler = id
  button.textContent = RULERS[id].name
  button.addEventListener('click', () => {
    rulerId = id
    startScale()
  })
  ui.rulerPicker.append(button)
}

/** Shows the frame to fit over a real object. It lands on the table once the table is found. */
function startScale() {
  ruler?.dispose()
  ruler = new Ruler(rulerId)
  for (const b of ui.rulerPicker.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.ruler === rulerId))
  select(null)
  ui.scale.hidden = false
  ui.shutter.style.visibility = 'hidden'
  for (const p of panels) p.root.visible = false
  ui.labels.hidden = true
}

function dropRuler(r: Ruler, point: THREE.Vector3) {
  r.root.position.copy(point).divideScalar(unit())
  r.root.rotation.y = Math.atan2(cameraAt.x - point.x, cameraAt.z - point.z)
  session?.world.add(r.root)
}

function endScale() {
  ruler?.dispose()
  ruler = null
  ui.scale.hidden = true
  ui.shutter.style.visibility = ''
  ui.labels.hidden = false
  for (const p of panels) p.root.visible = true
  select(null)
}

ui.rulerDone.addEventListener('click', () => {
  if (!session || !ruler) return
  // The frame had to grow by this factor to match, so a metre is that much bigger here.
  const { factor } = ruler
  session.world.scale.multiplyScalar(factor)
  // Posters already placed stay on their spot and take their true size.
  for (const p of panels) p.root.position.divideScalar(factor)
  scaleKnown = true
  endScale()
  toast('Scale set. Centimetres are now true on this table.')
})

function onInterrupted() {
  if (!scaleKnown || ruler) return
  scaleKnown = false
  toast('The camera was interrupted, so centimetres may be off. Tap “Set the scale again”.', 6000)
}

$('ruler-skip').addEventListener('click', endScale)
ui.rescale.addEventListener('click', startScale)
repeatWhileHeld($<HTMLButtonElement>('ruler-less'), () => ruler?.setFactor(ruler.factor / 1.01))
repeatWhileHeld($<HTMLButtonElement>('ruler-more'), () => ruler?.setFactor(ruler.factor * 1.01))

// ---------------------------------------------------------------- photos

const photos: Photo[] = []

ui.shutter.addEventListener('click', async () => {
  const here = session
  if (!here || ui.shutter.disabled) return
  ui.shutter.disabled = true
  const outlined = selected
  outlined?.setSelected(false)
  try {
    await twoFrames()
    const blob = await here.capture()
    if (session !== here) return
    if (!blob) return cleanScreen()
    preview = makePhoto(blob)
    photos.unshift(preview)
    paintGallery()
    ui.previewImage.src = preview.url
    ui.preview.hidden = false
  } catch (e) {
    console.error(e)
    toast('The photo did not work. Try again.')
  } finally {
    if (selected === outlined) outlined?.setSelected(true)
    ui.shutter.disabled = false
  }
})

/** Lets the outline disappear from the picture first. In WebXR, page frames may pause, so time decides. */
const twoFrames = () => new Promise((r) => setTimeout(r, 80))

/** For browsers that keep the camera picture to themselves: clear the screen for a phone screenshot. */
function cleanScreen() {
  toast('This browser keeps the camera picture private. Take a phone screenshot once the buttons are gone, then tap the screen.', 4500)
  const here = session
  setTimeout(() => {
    if (session !== here) return
    ui.ar.classList.add('clean')
    ui.stage.addEventListener('click', () => ui.ar.classList.remove('clean'), { once: true })
  }, 4500)
}

async function save(photo: Photo) {
  try {
    const how = await savePhoto(photo)
    if (how === 'downloaded') toast('Saved to your downloads. It also stays on the start screen until you close the page.')
    return how
  } catch {
    toast('The photo was not saved. Try again from the start screen.')
  }
}

$('preview-close').addEventListener('click', () => (ui.preview.hidden = true))
$('preview-save').addEventListener('click', async () => {
  if (!preview) return
  const how = await save(preview)
  if (how === 'shared' || how === 'downloaded') ui.preview.hidden = true
})

function paintGallery() {
  ui.gallery.hidden = photos.length === 0
  ui.galleryList.replaceChildren(
    ...photos.map((photo, i) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      const image = document.createElement('img')
      image.src = photo.url
      image.alt = `Photo ${photos.length - i}`
      button.append(image, 'Save')
      button.addEventListener('click', () => void save(photo))
      item.append(button)
      return item
    }),
  )
}

// ---------------------------------------------------------------- Apple's viewer

const sizeText = ({ w, h, t }: Size) => `${w} × ${h} × ${t} cm`

function paintQuickLook() {
  if (!quickLookSupported) return
  ui.quicklook.hidden = false
  ui.quicklook.textContent = `Open this ${POSTERS[poster].name} poster in Apple AR, ${sizeText(nextSize)}`
  ui.quicklookCheck.hidden = ui.quicklookHint.hidden = ui.table.hidden = false
  paintTable()
  ui.quicklookAll.hidden = lastLayout.length < 2
  ui.quicklookAll.textContent = `Open my last ${lastLayout.length} placed posters in Apple AR`
}

async function openInAppleAR(button: HTMLButtonElement, layout: Placed[], extra: Pick<UsdzOptions, 'card' | 'table'> = {}) {
  const label = button.textContent
  button.disabled = true
  button.textContent = 'Preparing…'
  try {
    const { buildUsdz, openQuickLook } = await import('./quicklook')
    openQuickLook(await buildUsdz(layout, { dimensions: ui.showDims.checked, ...extra }))
  } catch (e) {
    console.error(e)
    ui.startHint.textContent = 'Apple’s viewer could not open. Try again.'
  } finally {
    button.disabled = false
    button.textContent = label
    paintQuickLook()
  }
}

/** One poster at the size on the start screen, lying flat on the table. */
const onePoster = (): Placed[] => [{ poster, size: { ...nextSize }, standing: false, x: 0, z: 0, yaw: 0 }]

ui.quicklook.addEventListener('click', () => openInAppleAR(ui.quicklook, onePoster()))
ui.quicklookCheck.addEventListener('click', () => openInAppleAR(ui.quicklookCheck, onePoster(), { card: true }))
ui.quicklookAll.addEventListener('click', () => openInAppleAR(ui.quicklookAll, lastLayout))

// A poster in each corner of a table.
const table: Table = { length: 1.2, width: 0.8 }

function paintTable() {
  const corners = cornerLayout(table, nextSize)
  drawTable(ui.tableDrawing, corners)
  ui.tableHint.classList.toggle('bad', !corners.fits)
  ui.tableHint.textContent = corners.fits
    ? `2 Menu and 2 Game posters, each ${sizeText(nextSize)}. To change them, use the sizes at the top.`
    : tooSmall(nextSize)
  ui.tableOpen.disabled = !corners.fits
  ui.tableOpen.textContent = `Open this ${corners.long} × ${corners.short} m table in Apple AR`
}

tableControls($('table-size'), table, paintTable)
ui.tableOpen.addEventListener('click', () => {
  const corners = cornerLayout(table, nextSize)
  if (corners.fits) void openInAppleAR(ui.tableOpen, corners.posters, { table: corners })
})

// ---------------------------------------------------------------- small things

let toastTimer = 0
function toast(message: string, ms = 3200) {
  clearTimeout(toastTimer)
  // During WebXR only what is inside the camera screen can be seen.
  ;(session ? ui.ar : document.body).append(ui.toast)
  ui.toast.textContent = message
  ui.toast.hidden = false
  toastTimer = window.setTimeout(() => (ui.toast.hidden = true), ms)
}

// Safari still zooms the page on pinch unless told not to.
document.addEventListener('gesturestart', (e) => e.preventDefault())

// Used on the size tags, which are drawn on a canvas.
void document.fonts.load('700 72px Poppins')
homeSize.set(nextSize)
choose('menu')
