import { animate } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { mixOklab } from '@/lib/color'
import { curve } from '@/lib/motion'
import type { Color, Comparison } from '@/lib/types'
import { alone, braid, type Span } from './sides'

const TAU = Math.PI * 2
const IDLE = 0.32 // radians a second
const HOVER = 1
const SHADES = 40
/** Any CSS colour as hex: canvas parses plain hex far faster than oklch() or color-mix(), and it is set hundreds of times a frame. */
const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
const solid = (css: string) => {
  if (!swatch) return '#808080'
  swatch.fillStyle = css
  swatch.fillRect(0, 0, 1, 1)
  return `#${[...swatch.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

interface Strand { hex: string[]; edge: Float64Array; speed: Float64Array; goal: Float64Array }
const strandOf = (hex: string[], spans: Span[], old?: Strand): Strand => {
  const goal = Float64Array.from(spans.flatMap((s) => [s.from, s.to]))
  // The same number of colours travels from where it is; a new palette grows out of the middle.
  const keep = old && old.hex.join() === hex.join()
  return { hex, goal, edge: keep ? old.edge : Float64Array.from(goal, (g) => 0.5 + (g - 0.5) * 0.2), speed: keep ? old.speed : new Float64Array(goal.length) }
}

/** Two palettes as the strands of a helix. Shared colours are tied by rungs; the rest hangs loose on its own side. Decoration: the lists below say the same in words. */
export function Helix({ a, b, result, className }: { a: Color[] | null; b: Color[] | null; result: Comparison | null; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef({ a: null as Strand | null, b: null as Strand | null, ties: [] as { a: number; b: number; near: number }[], core: [0, 1] as [number, number], wind: 0, paint: () => {} })

  useEffect(() => {
    const s = scene.current
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const layout = result && a && b ? braid(a, b, result) : null
    s.a = a && strandOf(a.map((c) => c.hex), layout?.a ?? alone(a), s.a ?? undefined)
    s.b = b && strandOf(b.map((c) => c.hex), layout?.b ?? alone(b), s.b ?? undefined)
    if (layout) { s.ties = result!.shared.map((p) => ({ a: p.a, b: p.b, near: Math.max(0, 1 - p.delta_e / 10) })); s.core = layout.core }
    const to = layout && result!.shared.length ? 1 : 0
    if (reduced) {
      for (const x of [s.a, s.b]) if (x) x.edge = x.goal.slice()
      s.wind = to
      s.paint()
      return
    }
    const c = animate(s.wind, to, { duration: to ? 2.1 : 0.9, ease: curve.surge, onUpdate: (v) => { s.wind = v } })
    return () => c.stop()
  }, [a, b, result])

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx || !('ResizeObserver' in window)) return
    const s = scene.current
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let raf = 0
    let visible = true
    let past = 0
    let tick = 0
    let clock = 0
    let spin = 0.9
    let v = reduced ? 0 : 5
    let hovering = false
    let drag: { x: number; y: number; t: number } | null = null
    let scrolled = window.scrollY
    let ground = ''
    let token = ''
    let edge = ''
    const shades = new Map<string, string[]>()

    const theme = () => {
      const css = getComputedStyle(el)
      const next = css.getPropertyValue('--bg').trim()
      if (next === token) return
      token = next
      ground = solid(next)
      edge = mixOklab(ground, solid(css.getPropertyValue('--ink')), 0.28)
      shades.clear()
    }
    /** Colour is exact on the near side and sinks into the ground behind. */
    const shade = (hex: string, z: number) => {
      let list = shades.get(hex)
      if (!list) {
        list = Array.from({ length: SHADES }, (_, i) => mixOklab(hex, ground, (1 - i / (SHADES - 1)) * 0.62))
        shades.set(hex, list)
      }
      return list[Math.max(0, Math.min(SHADES - 1, Math.round((z + 1) * 0.72 * (SHADES - 1))))]!
    }

    const draw = () => {
      const tall = H > W * 1.05
      const L = tall ? H : W
      const across = tall ? W : H
      const R = Math.min(across * 0.34, L * 0.23)
      const wide = R * 0.36
      const w = s.wind
      const [c0, c1] = s.core
      const coils = Math.max(0.6, ((c1 - c0) * L) / (R * 4.1))
      // Alone, a strand runs off both edges; wound, its loose ends stay in view.
      const inset = -0.05 * (1 - w) + ((R * 0.26 + wide * 0.78) / L + 0.012) * w
      /** Along the axis, across it, and depth, before and after perspective. */
      const point = (u: number, side: 0 | 1) => {
        const inCore = Math.max(0, Math.min(1, (u - c0) / (c1 - c0 || 1)))
        const loose = Math.max(c0 - u, u - c1, 0)
        const free = 1 - w + w * Math.min(1, loose * 5)
        const angle = spin + side * Math.PI + TAU * (u * 0.75 + w * coils * inCore)
        const r = R * (1 + free * (0.1 + 0.16 * Math.sin(u * 7 + clock * 0.9 + side * 2)))
        const z = Math.sin(angle)
        const p = 3.4 / (3.4 - z)
        return { at: (inset + u * (1 - 2 * inset)) * L + z * R * 0.26, off: Math.cos(angle) * r * p + free * Math.sin(u * 4 - clock * 0.6 + side * 3) * R * 0.14, z, p }
      }
      const jobs: { z: number; run: () => void }[] = []
      const xy = (at: number, off: number): [number, number] => (tall ? [W / 2 + off, at] : [at, H / 2 + off])
      ;([s.a, s.b] as const).forEach((strand, side) => strand?.hex.forEach((hex, i) => {
        const from = strand.edge[i * 2]!
        const to = strand.edge[i * 2 + 1]!
        const turning = (Math.max(0, Math.min(to, c1) - Math.max(from, c0)) / (c1 - c0 || 1)) * coils * w
        const n = Math.max(2, Math.ceil(((to - from) * L) / 10), Math.ceil(turning * 80))
        let p = point(from, side as 0 | 1)
        for (let k = 1; k <= n; k++) {
          const a = p
          const b = (p = point(from + ((to - from) * k) / n, side as 0 | 1))
          const z = (a.z + b.z) / 2
          const trace = () => {
            const ha = (wide * a.p) / 2
            const hb = (wide * b.p) / 2
            const q = [xy(a.at - ha, a.off), xy(b.at - hb, b.off), xy(b.at + hb, b.off), xy(a.at + ha, a.off)]
            ctx.beginPath()
            q.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
            ctx.closePath()
          }
          // A hairline just behind its own ribbon keeps colours that match the page visible and parts the crossings.
          jobs.push({ z: z - 0.24, run: () => { trace(); ctx.strokeStyle = edge; ctx.lineWidth = wide * 0.13 * b.p + 2; ctx.stroke() } })
          jobs.push({ z, run: () => { trace(); ctx.fillStyle = ctx.strokeStyle = shade(hex, z); ctx.lineWidth = wide * 0.13 * b.p; ctx.fill(); ctx.stroke() } })
        }
      }))
      if (s.a && s.b && w > 0.4) {
        const reach = Math.min(1, (w - 0.4) / 0.6)
        for (const t of s.ties) {
          const from = s.a.edge[t.a * 2]!
          const to = s.a.edge[t.a * 2 + 1]!
          const n = Math.max(1, Math.round(((to - from) * L) / (R * 0.36)))
          for (let k = 0; k < n; k++) {
            const u = from + ((to - from) * (k + 0.5)) / n
            const ends = [point(u, 0), point(u, 1)] as const
            const mid = { at: (ends[0].at + ends[1].at) / 2, off: (ends[0].off + ends[1].off) / 2 }
            ends.forEach((e, side) => {
              const hex = (side ? s.b!.hex[t.b] : s.a!.hex[t.a])!
              jobs.push({ z: e.z * 0.5, run: () => {
                ctx.strokeStyle = shade(hex, e.z * 0.5)
                ctx.lineWidth = R * (0.035 + 0.075 * t.near) * e.p
                ctx.beginPath()
                ctx.moveTo(...xy(e.at, e.off))
                ctx.lineTo(...xy(e.at + (mid.at - e.at) * reach, e.off + (mid.off - e.off) * reach))
                ctx.stroke()
              } })
            })
          }
        }
      }
      ctx.clearRect(0, 0, W, H)
      ctx.lineJoin = 'round'
      jobs.sort((p, q) => p.z - q.z).forEach((j) => j.run())
    }
    s.paint = () => { theme(); draw() }

    const frame = (now: number) => {
      raf = visible ? requestAnimationFrame(frame) : 0
      const dt = Math.min(0.05, (now - past) / 1000 || 0)
      past = now
      clock += dt
      if (tick++ % 30 === 0) theme()
      if (!drag) {
        v += ((hovering ? HOVER : IDLE) * (v < 0 ? -1 : 1) - v) * (1 - Math.exp(-dt * 1.1))
        spin += v * dt
      }
      // Colours travel to their partners on springs.
      for (let left = dt; left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120)
        for (const x of [s.a, s.b]) x?.goal.forEach((g, i) => {
          x.speed[i]! += ((g - x.edge[i]!) * 34 - x.speed[i]! * 9.5) * h
          x.edge[i]! += x.speed[i]! * h
        })
      }
      draw()
    }
    const start = () => { if (!raf && visible && !reduced) { past = performance.now(); raf = requestAnimationFrame(frame) } }
    const resize = () => {
      W = el.clientWidth
      H = el.clientHeight
      const dpr = Math.min(devicePixelRatio || 1, 2)
      el.width = Math.round(W * dpr)
      el.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      s.paint()
    }
    const down = (e: PointerEvent) => { if (!e.button) { drag = { x: e.clientX, y: e.clientY, t: e.timeStamp }; v = 0; el.setPointerCapture(e.pointerId) } }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const turn = ((H > W * 1.05 ? e.clientX - drag.x : drag.y - e.clientY + (e.clientX - drag.x) * 0.5) / Math.max(1, Math.min(W, H))) * 4
      spin += turn
      v = v * 0.5 + (turn / Math.max(0.004, (e.timeStamp - drag.t) / 1000)) * 0.5
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp }
      if (reduced) draw()
    }
    const up = (e: PointerEvent) => {
      if (drag && e.timeStamp - drag.t > 90) v = 0
      v = Math.max(-22, Math.min(22, v))
      drag = null
    }
    const enter = (e: PointerEvent) => { hovering = e.pointerType === 'mouse' }
    const leave = () => { hovering = false }
    const scroll = () => { v = Math.max(-14, Math.min(14, v + (window.scrollY - scrolled) * 0.012)); scrolled = window.scrollY }
    const ro = new ResizeObserver(resize)
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; start() })
    ro.observe(el)
    io.observe(el)
    resize()
    start()
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerenter', enter)
    el.addEventListener('pointerleave', leave)
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      visible = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      s.paint = () => {}
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerenter', enter)
      el.removeEventListener('pointerleave', leave)
      window.removeEventListener('scroll', scroll)
    }
  }, [])

  return <canvas ref={canvas} aria-hidden className={`cursor-grab touch-pan-y active:cursor-grabbing ${className}`} />
}
