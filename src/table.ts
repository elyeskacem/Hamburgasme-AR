import { POSTERS, type PosterId, type Size } from './panels'
import type { Placed } from './quicklook'
import { stepButton } from './size-controls'

/** Table size in metres. Which one is longer doesn't matter. */
export interface Table {
  length: number
  width: number
}

const LIMIT = { min: 0.2, max: 6, slider: 3 }
const round2 = (n: number) => Math.round(n * 100) / 100
const round1 = (n: number) => Math.round(n * 10) / 10

/** Front is the long side nearest to the viewer. Each edge of the table ends in one Menu and one Game. */
const CORNERS: { poster: PosterId; right: 1 | -1; front: 1 | -1 }[] = [
  { poster: 'menu', right: -1, front: -1 },
  { poster: 'game', right: 1, front: -1 },
  { poster: 'game', right: -1, front: 1 },
  { poster: 'menu', right: 1, front: 1 },
]

export interface Corners {
  /** Table sides in metres, longest first. */
  long: number
  short: number
  /** Free space between two posters along each side, in cm. Below zero they overlap. */
  gapLong: number
  gapShort: number
  fits: boolean
  posters: Placed[]
}

/** Four posters, one flush in each corner, readable from the nearest long side. */
export function cornerLayout(table: Table, size: Size): Corners {
  const long = Math.max(table.length, table.width)
  const short = Math.min(table.length, table.width)
  const gapLong = round1(long * 100 - 2 * size.w)
  const gapShort = round1(short * 100 - 2 * size.h)
  return {
    long, short, gapLong, gapShort,
    fits: gapLong >= 0 && gapShort >= 0,
    posters: CORNERS.map(({ poster, right, front }) => ({
      poster,
      size: { ...size },
      standing: false,
      x: right * (long / 2 - size.w / 200),
      z: front * (short / 2 - size.h / 200),
      yaw: front === 1 ? 0 : Math.PI,
      // The size tags go on the edges that face the middle of the table.
      tags: { side: (-right * front) as 1 | -1, roomAcross: gapLong / 200, roomUp: gapShort / 200 },
    })),
  }
}

/** Length and width rows, in metres. */
export function tableControls(holder: HTMLElement, table: Table, onChange: () => void) {
  const rows = [
    { key: 'length', label: 'Length' },
    { key: 'width', label: 'Width' },
  ] as const
  for (const { key, label } of rows) {
    const row = document.createElement('div')
    row.className = 'dim'
    const name = document.createElement('label')
    name.htmlFor = `table-${key}`
    name.textContent = label
    const middle = document.createElement('div')
    middle.className = 'value'
    const output = document.createElement('output')
    output.htmlFor.add(name.htmlFor)
    const slider = document.createElement('input')
    Object.assign(slider, { type: 'range', id: name.htmlFor, min: String(LIMIT.min), max: String(LIMIT.slider), step: '0.05' })
    const paint = () => {
      output.value = `${table[key]} m`
      slider.value = String(table[key])
    }
    const apply = (value: number) => {
      table[key] = round2(Math.min(LIMIT.max, Math.max(LIMIT.min, value)))
      paint()
      onChange()
    }
    slider.addEventListener('input', () => apply(Number(slider.value)))
    middle.append(output, slider)
    row.append(
      name,
      stepButton('−', `Table ${label.toLowerCase()}: 1 cm less`, () => apply(table[key] - 0.01)),
      middle,
      stepButton('+', `Table ${label.toLowerCase()}: 1 cm more`, () => apply(table[key] + 0.01)),
    )
    holder.append(row)
    paint()
  }
}

/** The table seen from above, drawn to scale. */
export function drawTable(stage: HTMLElement, { long, short, gapLong, gapShort, fits, posters }: Corners) {
  const w = long * 100
  const h = short * 100
  const text = Math.max(w, h * 1.3) * 0.05
  const room = text * 2.4
  const label = (x: number, y: number, words: string, turned = false) =>
    `<text x="${x}" y="${y}" font-size="${text}"${turned ? ` transform="rotate(-90 ${x} ${y})"` : ''}>${words}</text>`
  const pieces = posters.map((p) => {
    const { w: pw, h: ph } = p.size
    const x = p.x * 100 + w / 2
    const y = p.z * 100 + h / 2
    return `<g transform="translate(${x} ${y}) rotate(${p.yaw ? 180 : 0})">
      <image href="${POSTERS[p.poster].image}" x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" preserveAspectRatio="none" />
      ${fits ? '' : `<rect class="clash" x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" />`}
    </g>`
  })
  const p = posters[0].size
  // A gap is only written where the words fit in it.
  const across = fits && gapLong > text * 4.2 ? label(w / 2, h - p.h / 2, `${gapLong} cm`) : ''
  const up = fits && gapShort > text * 1.5 ? label(p.w / 2, h / 2, `${gapShort} cm`) : ''
  stage.innerHTML = `<svg viewBox="${-room} ${-text * 0.5} ${w + room + text * 0.5} ${h + room + text * 0.5}" role="img"
    aria-label="Table from above, ${long} by ${short} m, with a poster in each corner: Menu back left and front right, Game back right and front left">
    <rect class="top" x="0" y="0" width="${w}" height="${h}" />${pieces.join('')}${across}${up}
    <g class="outer">${label(w / 2, h + room / 2, `${long} m`)}${label(-room / 2, h / 2, `${short} m`, true)}</g>
  </svg>`
}

/** What to tell when the posters are too big for the table. */
export function tooSmall(size: Size) {
  const short = Math.ceil(size.h * 2) / 100
  const long = Math.max(short, Math.ceil(size.w * 2) / 100)
  return `These posters overlap. At ${size.w} × ${size.h} cm the table must be at least ${long} × ${short} m.`
}
