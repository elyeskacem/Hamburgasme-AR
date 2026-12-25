/**
 * Test mode, only with ?sim in the address. It stands in for a phone's camera and
 * motion sensors: a patterned table filmed from a known height by a moving camera.
 * The real AR engine then runs on a computer, and its distances can be checked
 * against the true ones, which are written to the page title.
 */
const WIDTH = 480
const HEIGHT = 640
const FOV = (65 * Math.PI) / 180
const PITCH = (50 * Math.PI) / 180
const CAMERA_HEIGHT = 0.45

type Vec = [number, number, number]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Position and acceleration of the pretend phone, in metres. */
function motion(ms: number): { pos: Vec; acc: Vec } {
  const t = ms / 1000
  const w = 2 * Math.PI * 0.45
  const ramp = Math.min(1, t / 2)
  const along = 0.12 * Math.sin(w * t) * ramp
  const accel = -0.12 * w * w * Math.sin(w * t) * ramp
  const look: Vec = [0, -Math.sin(PITCH), -Math.cos(PITCH)]
  return {
    pos: [0, CAMERA_HEIGHT + look[1] * along, look[2] * along],
    acc: [0, look[1] * accel, look[2] * accel],
  }
}

function tableTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 2048
  const g = c.getContext('2d')!
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  g.fillStyle = '#b08a5c'
  g.fillRect(0, 0, 2048, 2048)
  for (let i = 0; i < 5000; i++) {
    const l = Math.floor(rnd() * 255)
    const s = 4 + rnd() * 34
    g.fillStyle = `rgb(${l},${Math.floor(l * 0.8)},${Math.floor(rnd() * 200)})`
    g.save()
    g.translate(rnd() * 2048, rnd() * 2048)
    g.rotate(rnd() * 3)
    g.fillRect(-s / 2, -s / 2, s, s * (0.3 + rnd()))
    g.restore()
  }
  // A bank-size card, 8.56 x 5.4 cm, where the camera looks. The table is 1 m wide.
  const px = 2048
  const x = 0.5 * px
  const y = (0.5 - CAMERA_HEIGHT / Math.tan(PITCH)) * px
  g.fillStyle = '#fff'
  g.fillRect(x - 0.0428 * px, y - 0.027 * px, 0.0856 * px, 0.054 * px)
  g.fillStyle = '#1d5fd1'
  g.fillRect(x - 0.0428 * px, y - 0.012 * px, 0.0856 * px, 0.008 * px)
  return c
}

function film(start: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true })!
  const program = gl.createProgram()!
  const add = (type: number, source: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    gl.attachShader(program, s)
  }
  add(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main() { v = a; gl_Position = vec4(a, 0., 1.); }')
  add(
    gl.FRAGMENT_SHADER,
    `precision highp float; varying vec2 v; uniform sampler2D tex; uniform vec3 eye; uniform vec2 lens; uniform float pitch;
    void main() {
      vec3 r = vec3(v * lens, -1.);
      float c = cos(pitch), s = sin(pitch);
      r = vec3(r.x, c * r.y + s * r.z, -s * r.y + c * r.z);
      if (r.y > -.02) { gl_FragColor = vec4(.6, .65, .7, 1.); return; }
      gl_FragColor = texture2D(tex, (eye - eye.y / r.y * r).xz + .5);
    }`,
  )
  gl.bindAttribLocation(program, 0, 'a')
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tableTexture())
  gl.generateMipmap(gl.TEXTURE_2D)
  const at = (name: string) => gl.getUniformLocation(program, name)
  gl.uniform2f(at('lens'), (Math.tan(FOV / 2) * WIDTH) / HEIGHT, Math.tan(FOV / 2))
  gl.uniform1f(at('pitch'), PITCH)
  const eye = at('eye')
  const draw = () => {
    gl.uniform3fv(eye, motion(performance.now() - start).pos)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  draw()
  setInterval(draw, 33)
  return canvas
}

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

/** The engine only uses the camera on phones, so the browser has to look like one. */
function lookLikeAnIPhone() {
  const say = (name: string, value: unknown) => Object.defineProperty(navigator, name, { get: () => value, configurable: true })
  say('userAgent', IPHONE)
  say('platform', 'iPhone')
  say('vendor', 'Apple Computer, Inc.')
  say('maxTouchPoints', 5)
  say('userAgentData', undefined)
  const granted = async () => 'granted'
  Object.assign(DeviceMotionEvent, { requestPermission: granted })
  Object.assign(DeviceOrientationEvent, { requestPermission: granted })
}

export function pretendToBeAPhone() {
  lookLikeAnIPhone()
  const start = performance.now()
  let canvas: HTMLCanvasElement | undefined
  navigator.mediaDevices.getUserMedia = async () => (canvas ??= film(start)).captureStream(30)

  const c = Math.cos(PITCH)
  const s = Math.sin(PITCH)
  const axes: Vec[] = [[1, 0, 0], [0, c, -s], [0, s, c]]
  // With the opposite sign the engine's picture and motion disagree, and its scale drifts.
  const local = (v: Vec) => ({ x: dot(v, axes[0]), y: dot(v, axes[1]), z: dot(v, axes[2]) })
  setInterval(() => {
    const { acc } = motion(performance.now() - start)
    window.dispatchEvent(
      new DeviceMotionEvent('devicemotion', {
        acceleration: local(acc),
        accelerationIncludingGravity: local([acc[0], acc[1] + 9.81, acc[2]]),
        rotationRate: { alpha: 0, beta: 0, gamma: 0 },
        interval: 16,
      }),
    )
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 90 - (PITCH * 180) / Math.PI, gamma: 0 }))
  }, 16)
  setInterval(() => {
    const { pos } = motion(performance.now() - start)
    document.title = `True distance to the table: ${Math.round((pos[1] / Math.sin(PITCH)) * 100)} cm`
  }, 250)
}
