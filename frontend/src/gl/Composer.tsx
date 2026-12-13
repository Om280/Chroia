import { useEffect, useRef, useState, type RefObject } from 'react'
import { clamp, hexToOklab, hexToRgb } from '@/lib/color'

/* The picture is cut into square tiles. At progress 0 the tiles form the picture; at 1 every tile has travelled to the
   band of the palette colour it belongs to, so band widths are the true area each colour covers. */

const VERT = `#version 300 es
in vec2 aHome; in vec2 aTarget; in vec3 aColor; in float aRand;
uniform vec2 uRes; uniform float uCell; uniform float uP; uniform vec2 uMouse; uniform float uHover; uniform float uDpr;
out vec2 vHome; out vec3 vColor; out float vFlat;
void main(){
  // Each tile leaves on its own beat and accelerates hard; leftmost first.
  float order = aHome.x / uRes.x * .42 + aRand * .24;
  float t = clamp(uP * 1.66 - order, 0., 1.);
  t = t < .5 ? 16.*t*t*t*t*t : 1. - pow(-2.*t + 2., 5.) / 2.;
  float arc = sin(t * 3.14159);
  vec2 mid = uRes * vec2(.5, .46);
  vec2 pos = mix(aHome, aTarget, t);
  // In flight the picture turns into a vortex with depth: near tiles rush past the camera.
  float z = arc * (pow(aRand, 2.5) * 2.6 - .32);
  vec2 q = pos - mid;
  float turn = arc * (.55 + aRand * .9) * (1.15 - .75 * min(1., length(q) / uRes.x));
  q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
  q.y += arc * sin(aRand * 41. + aHome.x * .006) * uRes.y * .12;
  pos = mid + q * (1. + z * .62);
  vec2 d = pos - uMouse;
  float r = length(d);
  float lift = uHover * (1. - t) * smoothstep(uCell * 15., 0., r);
  pos += normalize(d + .001) * lift * uCell * 1.5;
  float size = uCell * (1. + z) * (1. - arc * .2) * (1. - lift * .5);
  gl_PointSize = max(1., size * uDpr + (t < .001 && lift < .001 || t > .999 ? .75 : 0.));
  vec2 c = pos / uRes * 2. - 1.;
  gl_Position = vec4(c.x, -c.y, -z * .3, 1.);
  vHome = aHome; vColor = aColor; vFlat = smoothstep(.35, .97, t);
}`
const FRAG = `#version 300 es
precision highp float;
in vec2 vHome; in vec3 vColor; in float vFlat;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec4 uCover; uniform float uCell;
out vec4 o;
void main(){
  vec2 px = vHome + (gl_PointCoord - .5) * uCell;
  vec3 tex = texture(uTex, px / uRes * uCover.zw + uCover.xy).rgb;
  o = vec4(mix(tex, vColor, vFlat), 1.);
}`

export interface ComposerProps {
  src: string
  colors: string[]
  /** 0 = picture, 1 = palette. Read every frame. */
  progress: RefObject<number>
  /** Focus point of the cover crop, 0..1. */
  focus?: [number, number]
  className?: string
  alt: string
  onReady?: () => void
  /** Cumulative band edges (0..1) once the tiles are assigned. */
  onBands?: (edges: number[]) => void
  /** The picture's own colour under the pointer, or null when it leaves. */
  onSample?: (s: { hex: string; x: number; y: number } | null) => void
}

export function Composer({ src, colors, progress, focus = [0.5, 0.5], className, alt, onReady, onBands, onSample }: ComposerProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cb = useRef({ onReady, onBands, onSample })
  cb.current = { onReady, onBands, onSample }
  const [fallback, setFallback] = useState(false)
  const key = colors.join()
  const [fx, fy] = focus

  useEffect(() => {
    const host = wrap.current!
    const el = canvas.current!
    const gl = el.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' })
    if (!gl) return setFallback(true)
    const palette = key.split(',')
    const img = new Image()
    let raf = 0
    let alive = true
    let visible = true
    let cleanup = () => {}

    img.onload = () => {
      if (!alive) return
      const prog = gl.createProgram()
      for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
        const sh = gl.createShader(type)!
        gl.shaderSource(sh, text)
        gl.compileShader(sh)
        gl.attachShader(prog, sh)
      }
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return setFallback(true)
      gl.useProgram(prog)
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      const U = (n: string) => gl.getUniformLocation(prog, n)
      const u = { res: U('uRes'), cell: U('uCell'), p: U('uP'), mouse: U('uMouse'), hover: U('uHover'), cover: U('uCover'), dpr: U('uDpr') }
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      const buf = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      ;[['aHome', 2, 0], ['aTarget', 2, 8], ['aColor', 3, 16], ['aRand', 1, 28]].forEach(([n, size, off]) => {
        const loc = gl.getAttribLocation(prog, n as string)
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, size as number, gl.FLOAT, false, 32, off as number)
      })

      const sampler = document.createElement('canvas')
      const ctx = sampler.getContext('2d', { willReadFrequently: true })!
      const labs = palette.map(hexToOklab)
      const rgbs = palette.map((h) => hexToRgb(h).map((v) => v / 255))
      let count = 0
      let W = 0
      let H = 0
      let pixels = new Uint8ClampedArray()
      let cols = 0
      let rows = 0
      let cell = 0

      const layout = () => {
        W = host.clientWidth
        H = host.clientHeight
        if (!W || !H) return
        const dpr = Math.min(devicePixelRatio || 1, 1.75)
        el.width = Math.round(W * dpr)
        el.height = Math.round(H * dpr)
        gl.viewport(0, 0, el.width, el.height)
        cell = Math.max(7, Math.sqrt((W * H) / 17000))
        cols = Math.ceil(W / cell)
        rows = Math.ceil(H / cell)
        const ia = img.naturalWidth / img.naturalHeight
        const va = W / H
        const sw = va > ia ? 1 : va / ia
        const sh = va > ia ? ia / va : 1
        const cover = [(1 - sw) * fx, (1 - sh) * fy, sw, sh] as const
        sampler.width = cols
        sampler.height = rows
        ctx.drawImage(img, cover[0] * img.naturalWidth, cover[1] * img.naturalHeight, sw * img.naturalWidth, sh * img.naturalHeight, 0, 0, cols, rows)
        pixels = ctx.getImageData(0, 0, cols, rows).data
        count = cols * rows
        const band = new Uint8Array(count)
        const totals = new Array(palette.length).fill(0)
        const memo = new Map<number, number>()
        for (let i = 0; i < count; i++) {
          const r = pixels[i * 4]!
          const g = pixels[i * 4 + 1]!
          const b = pixels[i * 4 + 2]!
          const k = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2)
          let best = memo.get(k)
          if (best === undefined) {
            const lab = hexToOklab(`#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`)
            let min = Infinity
            best = 0
            for (let j = 0; j < labs.length; j++) {
              const q = labs[j]!
              const d = (lab[0] - q[0]) ** 2 + 1.6 * ((lab[1] - q[1]) ** 2 + (lab[2] - q[2]) ** 2)
              if (d < min) { min = d; best = j }
            }
            memo.set(k, best)
          }
          band[i] = best
          totals[best]++
        }
        // Fill the stage column by column, band after band; inside a band keep left-right and up-down order to avoid crossings.
        const idx = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => band[a]! - band[b]! || (a % cols) - (b % cols))
        for (let c = 0; c < cols; c++) idx.subarray(c * rows, (c + 1) * rows).sort((a, b) => band[a]! - band[b]! || Math.floor(a / cols) - Math.floor(b / cols))
        const data = new Float32Array(count * 8)
        idx.forEach((i, k) => {
          const rgb = rgbs[band[i]!]!
          data.set([((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * cell, (Math.floor(k / rows) + 0.5) * cell, ((k % rows) + 0.5) * cell, rgb[0]!, rgb[1]!, rgb[2]!, ((i * 2654435761) >>> 0) / 4294967296], k * 8)
        })
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
        gl.uniform2f(u.res, W, H)
        gl.uniform4f(u.cover, ...cover)
        gl.uniform1f(u.cell, cell)
        gl.uniform1f(u.dpr, dpr)
        let acc = 0
        cb.current.onBands?.(totals.map((t) => Math.min(1, ((acc += t) / count) * ((cols * cell) / W))))
        last = NaN
      }

      let last = NaN
      let mx = -999
      let my = -999
      let hover = 0
      let hoverTo = 0
      const frame = () => {
        raf = visible ? requestAnimationFrame(frame) : 0
        const p = clamp(progress.current ?? 0)
        hover += (hoverTo - hover) * 0.12
        const sig = p + (hover > 0.002 ? mx * 7 + my * 13 + hover * 1000 : 0)
        if (sig === last || !count) return // nothing moved: skip the draw
        last = sig
        gl.uniform1f(u.p, p)
        gl.uniform2f(u.mouse, mx, my)
        gl.uniform1f(u.hover, hover > 0.002 ? hover : 0)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.drawArrays(gl.POINTS, 0, count)
      }
      const move = (e: PointerEvent) => {
        if (e.pointerType === 'touch') return
        const r = host.getBoundingClientRect()
        mx = e.clientX - r.left
        my = e.clientY - r.top
        const inside = mx >= 0 && my >= 0 && mx < r.width && my < r.height && (progress.current ?? 0) < 0.05
        hoverTo = inside ? 1 : 0
        if (!inside) return cb.current.onSample?.(null)
        const i = (Math.floor(my / cell) * cols + Math.floor(mx / cell)) * 4
        cb.current.onSample?.({ hex: `#${((1 << 24) | (pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!).toString(16).slice(1)}`, x: mx, y: my })
      }
      const leave = () => { hoverTo = 0; cb.current.onSample?.(null) }
      const ro = new ResizeObserver(layout)
      const io = new IntersectionObserver(([e]) => {
        visible = e!.isIntersecting
        if (visible && !raf) raf = requestAnimationFrame(frame)
      })
      const parent = host.parentElement ?? host
      parent.addEventListener('pointermove', move)
      parent.addEventListener('pointerleave', leave)
      layout()
      ro.observe(host)
      io.observe(host)
      frame()
      el.style.opacity = '1'
      cb.current.onReady?.()
      cleanup = () => {
        ro.disconnect()
        io.disconnect()
        parent.removeEventListener('pointermove', move)
        parent.removeEventListener('pointerleave', leave)
        gl.deleteBuffer(buf)
        gl.deleteProgram(prog)
      }
    }
    img.src = src
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      cleanup()
    }
  }, [src, key, fx, fy, progress])

  return (
    <div ref={wrap} className={className}>
      {fallback && <img src={src} alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: `${fx * 100}% ${fy * 100}%` }} />}
      <canvas ref={canvas} role="img" aria-label={alt} className="absolute inset-0 size-full opacity-0" />
    </div>
  )
}
