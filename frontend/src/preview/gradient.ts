import { clamp, hexToOklab, hexToOklch, hexToRgb, oklabDistance, oklchToHex, mixOklab, rgbToHex } from '@/lib/color'

export type Kind = 'linear' | 'radial' | 'conic' | 'mesh'
export type Space = 'oklch' | 'oklab' | 'srgb'
export type Ease = 'linear' | 'smooth' | 'in' | 'out'
export interface Stop { key: string; hex: string; /** Palette colour this follows, if any. */ id: string | null; at: number }
export interface Point { key: string; hex: string; id: string | null; x: number; y: number }
export interface Gradient {
  kind: Kind; stops: Stop[]; points: Point[]; angle: number; cx: number; cy: number
  space: Space; hue: 'shorter' | 'longer'; hard: boolean; ease: Ease; join: boolean
  soft: number; warp: number; grain: number
}
export const MIN_STOPS = 2
export const MAX_STOPS = 12

/** Colour part way between two stops, the way CSS Color 4 does it: a grey borrows the other colour's hue. */
export function mix(a: string, b: string, t: number, space: Space, hue: 'shorter' | 'longer' = 'shorter'): string {
  if (space === 'oklab') return mixOklab(a, b, t)
  if (space === 'srgb') {
    const [x, y] = [hexToRgb(a), hexToRgb(b)]
    return rgbToHex(x.map((v, i) => v + (y[i]! - v) * t))
  }
  const [l1, c1, h1_] = hexToOklch(a)
  const [l2, c2, h2_] = hexToOklch(b)
  const h1 = c1 < 0.004 ? h2_ : h1_
  const h2 = c2 < 0.004 ? h1_ : h2_
  let d = ((h2 - h1 + 540) % 360) - 180
  if (hue === 'longer' && d !== 0) d += d > 0 ? -360 : 360
  return oklchToHex(l1 + (l2 - l1) * t, c1 + (c2 - c1) * t, (h1 + d * t + 720) % 360)
}
const EASE: Record<Ease, (t: number) => number> = { linear: (t) => t, smooth: (t) => t * t * (3 - 2 * t), in: (t) => t * t, out: (t) => 1 - (1 - t) ** 2 }

/** When a conic gradient joins its ends, the stops share this much of the turn and the rest blends back to the first. */
export const JOIN = 0.86
export const span = (g: Gradient) => (g.kind === 'conic' && g.join && !g.hard ? JOIN : 1)

type Flat = { hex: string; at: number }
export function ordered(g: Gradient): Flat[] {
  const s = span(g)
  const list = [...g.stops].sort((a, b) => a.at - b.at).map(({ hex, at }) => ({ hex, at: at * s }))
  return s < 1 ? [...list, { hex: list[0]!.hex, at: 100 }] : list
}
/** Stops as CSS needs them: hard edges become doubled stops, easing becomes sampled ones. */
export function flatten(g: Gradient): Flat[] {
  const list = ordered(g)
  if (g.hard) return list.flatMap((s, i) => [{ hex: s.hex, at: i ? (list[i - 1]!.at + s.at) / 2 : 0 }, { hex: s.hex, at: i < list.length - 1 ? (s.at + list[i + 1]!.at) / 2 : 100 }])
  if (g.ease === 'linear') return list
  return list.flatMap((s, i) => {
    const n = list[i + 1]
    if (!n) return [s]
    return Array.from({ length: 8 }, (_, k) => ({ hex: k ? mix(s.hex, n.hex, EASE[g.ease](k / 8), g.space, g.hue) : s.hex, at: s.at + ((n.at - s.at) * k) / 8 }))
  })
}
/** The gradient as `size` colours from start to end, for pixels and SVG. */
export function ramp(g: Gradient, size: number): string[] {
  const list = flatten(g)
  let i = 0
  return Array.from({ length: size }, (_, k) => {
    const at = (k / (size - 1)) * 100
    while (i < list.length - 2 && at >= list[i + 1]!.at) i++
    const [a, b] = [list[i]!, list[i + 1] ?? list[i]!]
    return mix(a.hex, b.hex, b.at > a.at ? clamp((at - a.at) / (b.at - a.at)) : at >= b.at ? 1 : 0, g.space, g.ease === 'linear' ? g.hue : 'shorter')
  })
}

const pct = (n: number) => `${+n.toFixed(1)}%`
const list = (stops: Flat[]) => stops.map((s) => `${s.hex} ${pct(s.at)}`).join(', ')
const shape = (g: Gradient) => (g.kind === 'linear' ? `${+g.angle.toFixed(2)}deg` : g.kind === 'radial' ? `circle farthest-corner at ${pct(g.cx)} ${pct(g.cy)}` : `from ${+g.angle.toFixed(2)}deg at ${pct(g.cx)} ${pct(g.cy)}`)

function meshLayers(g: Gradient, modern: boolean) {
  const reach = 46 + g.soft * 0.34
  return g.points.slice(0, -1).map((p) => `radial-gradient(circle at ${pct(p.x)} ${pct(p.y)}${modern ? ' in oklab' : ''}, ${p.hex} 0%, ${p.hex}00 ${pct(reach)})`)
}
/** Modern `background` value, and one for browsers without interpolation spaces. */
export function background(g: Gradient): { modern: string; fallback: string } {
  if (g.kind === 'mesh') {
    const base = g.points.at(-1)!.hex
    return { modern: [...meshLayers(g, true), base].join(', '), fallback: [...meshLayers(g, false), base].join(', ') }
  }
  const stops = flatten(g)
  const eased = g.ease !== 'linear' && !g.hard
  // Without interpolation spaces, sampled stops keep the fallback close to the real thing.
  const plain = g.hard || g.space === 'srgb' ? stops : ramp(g, 9).map((hex, i) => ({ hex, at: i * 12.5 }))
  const method = g.space === 'oklch' ? ` in oklch${g.hue === 'longer' && !eased ? ' longer hue' : ''}` : ` in ${g.space}`
  return { modern: `${g.kind}-gradient(${shape(g)}${method}, ${list(stops)})`, fallback: `${g.kind}-gradient(${shape(g)}, ${list(plain)})` }
}
export function toCss(g: Gradient): string {
  const { modern, fallback } = background(g)
  const tidy = (s: string) => (g.kind === 'mesh' ? s.replace(/\), /g, '),\n    ') : s)
  return `background: ${tidy(fallback)};\nbackground: ${tidy(modern)};`
}

/** Position along the gradient for a point, matching CSS geometry. Returns 0 to 1 (may overshoot). */
export function locate(g: Gradient, x: number, y: number, w: number, h: number): number {
  const rad = (g.angle * Math.PI) / 180
  if (g.kind === 'linear') {
    const [dx, dy] = [Math.sin(rad), -Math.cos(rad)]
    const len = Math.abs(w * dx) + Math.abs(h * dy)
    return ((x - w / 2) * dx + (y - h / 2) * dy) / len + 0.5
  }
  const [cx, cy] = [(g.cx / 100) * w, (g.cy / 100) * h]
  if (g.kind === 'radial') return Math.hypot(x - cx, y - cy) / Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy))
  return (((Math.atan2(x - cx, -(y - cy)) - rad) / (2 * Math.PI)) % 1 + 1) % 1
}

export function toSvg(g: Gradient, w: number, h: number): string {
  const n = g.hard ? 0 : 33
  const stops = (n ? ramp(g, n).map((hex, i) => ({ hex, at: (i / (n - 1)) * 100 })) : flatten(g)).map((s) => `<stop offset="${pct(s.at)}" stop-color="${s.hex}"/>`).join('')
  const [cx, cy] = [(g.cx / 100) * w, (g.cy / 100) * h]
  const rad = (g.angle * Math.PI) / 180
  const half = (Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad))) / 2
  const f = (v: number) => +v.toFixed(2)
  const def =
    g.kind === 'linear'
      ? `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${f(w / 2 - Math.sin(rad) * half)}" y1="${f(h / 2 + Math.cos(rad) * half)}" x2="${f(w / 2 + Math.sin(rad) * half)}" y2="${f(h / 2 - Math.cos(rad) * half)}">${stops}</linearGradient>`
      : `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)))}">${stops}</radialGradient>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${def}</defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`
}

const key = () => Math.random().toString(36).slice(2, 9)
type Swatch = { id: string; hex: string; weight: number }
export const spread = (colors: Swatch[]): Stop[] => colors.map((c, i) => ({ key: key(), id: c.id, hex: c.hex, at: colors.length < 2 ? 0 : Math.round((i / (colors.length - 1)) * 1000) / 10 }))

/** Points that keep their distance from each other: a golden-ratio sequence, turned by `seed`. */
export function scatter(colors: Swatch[], seed = 0): Point[] {
  return colors.map((c, i) => ({ key: key(), id: c.id, hex: c.hex, x: Math.round(6 + ((0.5 + (i + 1) * 0.754877 + seed * 0.37) % 1) * 88), y: Math.round(6 + ((0.5 + (i + 1) * 0.56984 + seed * 0.61) % 1) * 88) }))
}

export const START: Omit<Gradient, 'stops' | 'points'> = { kind: 'linear', angle: 135, cx: 50, cy: 50, space: 'oklab', hue: 'shorter', hard: false, ease: 'linear', join: true, soft: 45, warp: 35, grain: 0 }

/** Starting points that use what this palette has: its darks, its brights, its widest contrast. */
export function presets(colors: Swatch[]): { name: string; g: Gradient }[] {
  const light = [...colors].sort((a, b) => hexToOklab(a.hex)[0] - hexToOklab(b.hex)[0])
  const chroma = [...colors].sort((a, b) => hexToOklch(b.hex)[1] - hexToOklch(a.hex)[1])
  const hue = [...colors].sort((a, b) => hexToOklch(a.hex)[2] - hexToOklch(b.hex)[2])
  const vivid = chroma.slice(0, Math.max(2, Math.ceil(colors.length * 0.6)))
  const dark = light[0]!
  const pale = light.at(-1)!
  // Starts at the darkest colour and always steps to the nearest one left, so neighbours blend cleanly.
  const path = [dark]
  for (const left = light.slice(1); left.length; ) {
    left.sort((a, b) => oklabDistance(a.hex, path.at(-1)!.hex) - oklabDistance(b.hex, path.at(-1)!.hex))
    path.push(left.shift()!)
  }
  const make = (name: string, stops: Swatch[], rest: Partial<Gradient>, points = scatter(colors)) => ({ name, g: { ...START, stops: spread(stops), points, ...rest } as Gradient })
  const glow = chroma[0] === dark ? (chroma[1] ?? dark) : chroma[0]!
  return [
    make('First light', light, { angle: 180, ease: 'smooth' }),
    make('Drift', light, { kind: 'mesh' }),
    make('Ember', [glow, dark], { kind: 'radial', cx: 50, cy: 108, ease: 'out', grain: 18 }),
    make('Quiet path', path, { angle: 90 }),
    make('Lantern', light, { kind: 'mesh', soft: 62, warp: 70, grain: 14 }, scatter([pale, ...vivid, dark, dark].map((c) => ({ ...c })), 3)),
    make('Turntable', hue, { kind: 'conic', angle: 210 }),
    make('Long way round', [vivid[0]!, vivid[1] ?? pale], { space: 'oklch', hue: 'longer', angle: 60 }),
    make('Awning', path, { angle: 115, hard: true }),
    make('Porthole', [...light].reverse(), { kind: 'radial', cx: 68, cy: 36, hard: true }),
    make('Horizon', [dark, glow, pale], { angle: 0, ease: 'smooth' }),
  ]
}
