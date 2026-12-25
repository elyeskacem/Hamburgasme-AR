import { DEFAULT_SIZE, LIMITS, clampDim, resizeLocked, type Dim, type Size } from './panels'

const ROWS: { key: Dim; label: string }[] = [
  { key: 'w', label: 'Width' },
  { key: 'h', label: 'Height' },
  { key: 't', label: 'Thickness' },
]

// Sliders cover the everyday range; the buttons and pinching reach the full one.
const SLIDER_MAX: Record<Dim, number> = { w: 100, h: 100, t: 10 }

let serial = 0

/** Width, height and thickness rows. Width and height move together until unlocked. */
export function sizeControls(holder: HTMLElement, onChange: (size: Size) => void) {
  let size: Size = { ...DEFAULT_SIZE }
  const prefix = `size${serial++}`
  const parts = {} as Record<Dim, { output: HTMLOutputElement; slider: HTMLInputElement }>

  const lock = document.createElement('input')
  lock.type = 'checkbox'
  lock.checked = true

  const apply = (key: Dim, raw: number) => {
    const value = clampDim(key, raw)
    if (value === size[key]) return paint()
    if (key !== 't' && lock.checked) {
      size = resizeLocked(size, key, value)
    } else {
      size = { ...size, [key]: value }
      // Stretched on purpose: these are the proportions to keep from now on.
      if (key !== 't') size.ratio = size.w / size.h
    }
    paint()
    onChange({ ...size })
  }

  const paint = () => {
    for (const { key } of ROWS) {
      parts[key].output.value = `${size[key]} cm`
      parts[key].slider.value = String(size[key])
    }
  }

  for (const { key, label } of ROWS) {
    const { min, step } = LIMITS[key]
    const row = document.createElement('div')
    row.className = 'dim'
    const id = `${prefix}-${key}`
    const name = document.createElement('label')
    name.htmlFor = id
    name.textContent = label
    const middle = document.createElement('div')
    middle.className = 'value'
    const output = document.createElement('output')
    output.htmlFor.add(id)
    const slider = document.createElement('input')
    Object.assign(slider, { type: 'range', id, min: String(min), max: String(SLIDER_MAX[key]), step: String(step === 0.1 ? 0.1 : 'any') })
    slider.addEventListener('input', () => apply(key, Math.round(Number(slider.value) / step) * step))
    middle.append(output, slider)
    parts[key] = { output, slider }
    row.append(
      name,
      stepButton('−', `${label}: less`, () => apply(key, size[key] - step)),
      middle,
      stepButton('+', `${label}: more`, () => apply(key, size[key] + step)),
    )
    holder.append(row)
  }

  const lockRow = document.createElement('label')
  lockRow.className = 'lock'
  lockRow.append(lock, 'Keep the poster’s proportions')
  holder.append(lockRow)

  return {
    set(next: Size) {
      size = { ...next }
      paint()
    },
  }
}

export function stepButton(text: string, label: string, act: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = text
  button.setAttribute('aria-label', label)
  repeatWhileHeld(button, act)
  return button
}

export function repeatWhileHeld(button: HTMLButtonElement, act: () => void) {
  let timer = 0
  let held = false
  const stop = () => {
    clearTimeout(timer)
    clearInterval(timer)
  }
  button.addEventListener('pointerdown', () => {
    held = false
    stop()
    timer = window.setTimeout(() => {
      held = true
      timer = window.setInterval(act, 70)
    }, 400)
  })
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, stop)
  button.addEventListener('contextmenu', (e) => e.preventDefault())
  button.addEventListener('click', () => {
    if (!held) act()
    held = false
  })
}
