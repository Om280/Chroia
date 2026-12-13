import { useEffect, useRef } from 'react'
import { hexToOklab } from '@/lib/color'

/* Marbled paint made only of the given colours. The pointer drags the surface and the paint keeps moving after it. */
const MAX = 8
const TRAIL = 10
const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT; uniform float uScale; uniform int uN;
uniform vec4 uCol[${MAX}];       // oklab + cumulative share
uniform vec4 uTrail[${TRAIL}];   // position, velocity
uniform vec3 uGround; uniform float uCalm;
out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.1; a *= .5; } return s; }
float field(vec2 p){
  vec2 q = vec2(fbm(p + uT*.045), fbm(p + vec2(5.2,1.3) - uT*.035));
  vec2 r = vec2(fbm(p + 2.6*q + vec2(1.7,9.2) + uT*.05), fbm(p + 2.6*q + vec2(8.3,2.8)));
  return fbm(p + 2.2*r + vec2(q.y, -q.x));
}
vec3 toRgb(vec3 c){
  float l = c.x + .3963377774*c.y + .2158037573*c.z, m = c.x - .1055613458*c.y - .0638541728*c.z, s = c.x - .0894841775*c.y - 1.291485548*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  vec3 v = vec3(4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.707614701*s);
  v = clamp(v,0.,1.);
  return mix(v*12.92, 1.055*pow(v, vec3(1./2.4))-.055, step(.0031308, v));
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x/uRes.y;
  vec2 p = vec2(uv.x*asp, uv.y);
  for(int i=0;i<${TRAIL};i++){
    vec2 d = p - vec2(uTrail[i].x*asp, uTrail[i].y);
    float g = exp(-dot(d,d)*26.);
    p -= uTrail[i].zw * g;
    p += vec2(-d.y, d.x) * length(uTrail[i].zw) * g * 2.4;
  }
  p *= uScale;
  float f = field(p);
  // Fold the field like a marbler's comb: every colour returns in several veins and keeps roughly its share.
  float v = clamp(abs(fract(f*2.1 + .12)*2. - 1.), 0., .9999);
  vec3 c = uCol[0].rgb; float edge = fwidth(v)*1.1 + .004;
  for(int i=1;i<uN;i++) c = mix(c, uCol[i].rgb, smoothstep(uCol[i-1].w - edge, uCol[i-1].w + edge*2. + .035, v));
  // Relief: light raking across the paint's own ridges.
  vec2 grad = vec2(dFdx(f), dFdy(f)) * uRes.y * .1;
  c.x += clamp(dot(grad, vec2(-.5,.8)), -.05, .06);
  c = mix(c, uGround, uCalm * smoothstep(1.15, .1, uv.x*.75 + abs(uv.y-.55)*.5));
  o = vec4(toRgb(c) + (hash(gl_FragCoord.xy)-.5)*.012, 1.);
}`

export interface PigmentProps {
  colors: { hex: string; weight?: number }[]
  /** Larger = finer marbling. */
  scale?: number
  speed?: number
  /** Share of the screen's resolution to draw at. Higher is sharper and slower. */
  detail?: number
  /** Pull the left side towards this colour by `calm` (0..1) so text stays readable. */
  ground?: string
  calm?: number
  className?: string
}

export function Pigment({ colors, scale = 1.5, speed = 1, detail = 0.7, ground, calm = 0, className }: PigmentProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const props = useRef({ colors, scale, speed, detail, ground, calm })
  props.current = { colors, scale, speed, detail, ground, calm }
  const wake = useRef(() => {})
  useEffect(() => wake.current(), [colors, ground, calm])

  useEffect(() => {
    const el = canvas.current!
    const gl = el.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' })
    if (!gl) return // the first colour stays visible as the CSS background
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const prog = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, text)
      gl.compileShader(sh)
      gl.attachShader(prog, sh)
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = Object.fromEntries(['uRes', 'uT', 'uScale', 'uN', 'uCol', 'uTrail', 'uGround', 'uCalm'].map((n) => [n, gl.getUniformLocation(prog, n)]))

    const target = () => {
      const list = props.current.colors.slice(0, MAX)
      const sum = list.reduce((s, c) => s + Math.max(c.weight ?? 1, 0.04), 0) || 1
      let acc = 0
      return list.map((c) => [...hexToOklab(c.hex), (acc += Math.max(c.weight ?? 1, 0.04) / sum)])
    }
    // Colours move on critically damped springs, so a palette change pours in with momentum.
    const pos = new Float32Array(MAX * 4).fill(1)
    const vel = new Float32Array(MAX * 4)
    target().forEach((c, i) => pos.set(c, i * 4))
    const trail = new Float32Array(TRAIL * 4)
    let head = 0
    let px = 0
    let py = 0
    let seen = 0
    let t = 40
    let last = performance.now()
    let raf = 0
    let visible = true
    let calmNow = props.current.calm

    const size = () => {
      const k = Math.min(devicePixelRatio || 1, 1.5) * props.current.detail
      el.width = Math.max(2, Math.round(el.clientWidth * k))
      el.height = Math.max(2, Math.round(el.clientHeight * k))
      gl.viewport(0, 0, el.width, el.height)
    }
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const goal = target()
      let energy = 0
      for (let i = 0; i < MAX; i++) {
        const g = goal[i] ?? goal.at(-1)!
        for (let k = 0; k < 4; k++) {
          const j = i * 4 + k
          if (still) { pos[j] = g[k]!; continue }
          vel[j]! += ((g[k]! - pos[j]!) * 34 - vel[j]! * 10.5) * dt
          pos[j]! += vel[j]! * dt
          energy += Math.abs(vel[j]!)
        }
      }
      for (let i = 0; i < TRAIL; i++) {
        trail[i * 4 + 2]! *= Math.exp(-dt * 1.5)
        trail[i * 4 + 3]! *= Math.exp(-dt * 1.5)
      }
      if (!still) t += dt * props.current.speed * (1 + Math.min(3, energy * 0.9))
      calmNow += (props.current.calm - calmNow) * Math.min(1, dt * 5)
      gl.uniform2f(U.uRes!, el.width, el.height)
      gl.uniform1f(U.uT!, t)
      gl.uniform1f(U.uScale!, props.current.scale)
      gl.uniform1i(U.uN!, Math.max(1, goal.length))
      gl.uniform4fv(U.uCol!, pos)
      gl.uniform4fv(U.uTrail!, trail)
      gl.uniform3fv(U.uGround!, hexToOklab(props.current.ground ?? props.current.colors[0]?.hex ?? '#808080'))
      gl.uniform1f(U.uCalm!, still ? props.current.calm : calmNow)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = visible && !still ? requestAnimationFrame(frame) : 0
    }
    const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame) } }
    wake.current = run
    const move = (e: PointerEvent) => {
      if (!visible) return
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      const y = 1 - (e.clientY - r.top) / r.height
      const fresh = e.timeStamp - seen < 120
      const dx = x - px
      const dy = y - py
      if (fresh && Math.hypot(dx, dy) < 0.012) return
      px = x; py = y; seen = e.timeStamp
      if (!fresh || x < -0.1 || x > 1.1 || y < -0.1 || y > 1.1) return
      const lim = (v: number) => Math.max(-0.16, Math.min(0.16, v * 1.5))
      trail.set([x, y, lim(dx), lim(dy)], head * 4)
      head = (head + 1) % TRAIL
    }
    const ro = new ResizeObserver(() => { size(); run() })
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; if (visible) run() })
    size()
    ro.observe(el)
    io.observe(el)
    if (!still) window.addEventListener('pointermove', move, { passive: true })
    run()
    return () => {
      wake.current = () => {}
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', move)
      gl.deleteProgram(prog)
      gl.deleteBuffer(buf)
    }
  }, [])
  return <canvas ref={canvas} aria-hidden className={className} style={{ background: colors[0]?.hex }} />
}
