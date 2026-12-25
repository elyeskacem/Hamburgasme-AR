import { DEFAULT_SIZE, POSTERS, type PosterId, type Size } from './panels'

/** How far the drawing is turned, and how much it is seen from above, in degrees. */
const TURN = 32
const TILT = { standing: 14, flat: 42 }
const rad = (degrees: number) => (degrees * Math.PI) / 180

/** A bank-size card stands beside the poster, so its size can be judged by eye. */
const CARD = { w: 8.56, h: 5.4 }
const CARD_GAP = 5

const hex = (n: number, k: number) => {
  const part = (shift: number) => Math.min(255, Math.round(((n >> shift) & 255) * k))
  return `rgb(${part(16)} ${part(8)} ${part(0)})`
}

/** The poster as a solid panel on the start screen, drawn with CSS, with its size on its edges. */
export function posterPreview(stage: HTMLElement) {
  stage.setAttribute('role', 'img')
  stage.innerHTML = `
    <div class="solid">
      <i class="front"></i><i class="right"></i><i class="top"></i><i class="bottom"></i>
      <b class="edge along-w"><span></span></b>
      <b class="edge along-h"><span></span></b>
      <b class="edge along-t"><span></span></b>
      <i class="card"></i>
    </div>`
  const find = (selector: string) => stage.querySelector<HTMLElement>(selector)!
  const solid = find('.solid')
  const front = find('.front')
  const right = find('.right')
  const top = find('.top')
  const bottom = find('.bottom')
  const alongW = find('.along-w')
  const alongH = find('.along-h')
  const alongT = find('.along-t')
  const card = find('.card')

  let poster: PosterId = 'menu'
  let standing = true
  let size: Size = { ...DEFAULT_SIZE }

  const box = (el: HTMLElement, w: number, h: number, transform: string) => {
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    el.style.marginLeft = `${-w / 2}px`
    el.style.marginTop = `${-h / 2}px`
    el.style.transform = transform
  }

  const draw = () => {
    const { clientWidth, clientHeight } = stage
    if (!clientWidth || !clientHeight) return
    // Pixels per cm. The scale holds for everyday sizes, so growing the poster
    // looks like growing; only a poster too big for the stage zooms it out.
    const tilt = rad(standing ? TILT.standing : TILT.flat)
    const cos = Math.cos(rad(TURN))
    const sin = Math.sin(rad(TURN))
    const across = size.w + CARD_GAP + CARD.w
    // Along the line of sight, and upright: which side is which depends on how it sits.
    const [deep, high] = standing ? [size.t, size.h] : [size.h, size.t]
    const wide = across * cos + deep * sin
    const tall = high * Math.cos(tilt) + (size.w * sin + deep * cos) * Math.sin(tilt)
    const k = Math.min((clientHeight * 0.6) / 28, (clientWidth - 96) / wide, (clientHeight - 64) / tall)
    const w = size.w * k
    const h = size.h * k
    const t = size.t * k

    front.style.backgroundImage = `url("${POSTERS[poster].image}")`
    right.style.background = hex(POSTERS[poster].side, 0.8)
    top.style.background = hex(POSTERS[poster].side, 1.2)
    bottom.style.background = hex(POSTERS[poster].side, 1.1)
    solid.style.transform = `rotateX(${-(standing ? TILT.standing : TILT.flat)}deg) rotateY(${-TURN}deg) rotateX(${standing ? 0 : 90}deg)`
    box(front, w, h, `translateZ(${t / 2}px)`)
    box(right, t, h, `rotateY(90deg) translateZ(${w / 2}px)`)
    box(top, w, t, `rotateX(90deg) translateZ(${h / 2}px)`)
    box(bottom, w, t, `rotateX(-90deg) translateZ(${h / 2}px)`)

    // Each edge line is a strip in the plane of the side it measures.
    box(alongW, w, 22, `translate3d(0, ${h / 2 + 15}px, ${t / 2}px)`)
    box(alongH, h, 22, `translate3d(${-w / 2 - 15}px, 0, ${t / 2}px) rotateZ(-90deg)`)
    box(alongT, t, 22, `rotateY(90deg) translate3d(0, ${h / 2 + 15}px, ${w / 2}px)`)
    find('.along-w span').textContent = `${size.w} cm`
    find('.along-h span').textContent = `${size.h} cm`
    find('.along-t span').textContent = `${size.t} cm`

    const cw = CARD.w * k
    const ch = CARD.h * k
    box(card, cw, ch, `translate3d(${-w / 2 - 34 - cw / 2}px, ${h / 2 - ch / 2}px, ${t / 2}px)`)
    // Keeps the poster and the card together in the middle.
    solid.style.left = `calc(50% + ${((cw + 34) / 2) * cos - 6}px)`

    stage.setAttribute(
      'aria-label',
      `${POSTERS[poster].name} poster, ${size.w} cm wide, ${size.h} cm high and ${size.t} cm thick, ${standing ? 'standing up' : 'lying flat'} next to a bank-size card`,
    )
  }

  new ResizeObserver(draw).observe(stage)

  return {
    show(nextPoster: PosterId, nextSize: Size, nextStanding: boolean) {
      standing = nextStanding
      poster = nextPoster
      size = { ...nextSize }
      draw()
    },
  }
}
