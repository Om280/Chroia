/* Colour maths that must run at 60 fps. Kept in step with the Rust engine by shared/color-fixtures.json. */
export type RGB = [number, number, number]
export type LCH = [number, number, number]
export type Vision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia'

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

/** Accepts #rgb, rgb, #rrggbb, rrggbb. Returns lowercase #rrggbb or null. */
export function parseHex(input: string): string | null {
  const s = input.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join('')}`
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null
}
export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const rgbToHex = (rgb: readonly number[]) => `#${rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`

const linear = (hex: string): RGB => hexToRgb(hex).map((v) => toLinear(v / 255)) as RGB

export function hexToOklab(hex: string): RGB {
  const [r, g, b] = linear(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
export function hexToOklch(hex: string): LCH {
  const [L, a, b] = hexToOklab(hex)
  const c = Math.hypot(a, b)
  return [L, c, c < 1e-4 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360]
}
function oklchToLinear(L: number, c: number, h: number): RGB {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}
export const inGamut = (L: number, c: number, h: number) => oklchToLinear(L, c, h).every((v) => v >= -1e-4 && v <= 1 + 1e-4)
export function maxChroma(L: number, h: number): number {
  if (L <= 0 || L >= 1) return 0
  let lo = 0
  let hi = 0.4
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    if (inGamut(L, mid, h)) lo = mid
    else hi = mid
  }
  return lo
}
/** For colours already known to be inside sRGB. */
export const oklchToRgb = (L: number, c: number, h: number) => oklchToLinear(L, c, h).map((v) => toGamma(clamp(v)) * 255) as RGB
export function oklchToHex(L: number, c: number, h: number): string {
  L = clamp(L)
  if (!inGamut(L, c, h)) c = Math.min(c, maxChroma(L, h))
  return rgbToHex(oklchToRgb(L, c, h))
}

export function rgbToHsl([r, g, b]: readonly number[]): RGB {
  const [R, G, B] = [r! / 255, g! / 255, b! / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const d = max - min
  const l = (max + min) / 2
  if (d === 0) return [0, 0, l * 100]
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100]
}
export function hslToHex(h: number, s: number, l: number): string {
  s /= 100
  l /= 100
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
  }
  return rgbToHex([f(0), f(8), f(4)])
}

export function luminance(hex: string): number {
  const [r, g, b] = linear(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** Legible near-black or near-white for text placed on a palette colour. */
export const readableOn = (hex: string) => (contrast(hex, '#141414') >= contrast(hex, '#ffffff') ? '#141414' : '#ffffff')
export const oklabDistance = (a: string, b: string) => {
  const [x, y] = [hexToOklab(a), hexToOklab(b)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}
export function mixOklab(a: string, b: string, t: number): string {
  const [x, y] = [hexToOklab(a), hexToOklab(b)]
  const [L, A, B] = x.map((v, i) => v + (y[i]! - v) * t) as RGB
  return oklchToHex(L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI)
}
/** Warm/cool shift: rotate towards amber (70°) or blue (250°), tinting neutrals slightly. */
export function shiftTemperature(hex: string, amount: number): string {
  const [L, a, b] = hexToOklab(hex)
  const t = ((amount >= 0 ? 70 : 250) * Math.PI) / 180
  const k = Math.abs(amount) * 0.07
  const A = a + Math.cos(t) * k
  const B = b + Math.sin(t) * k
  return oklchToHex(L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360)
}

/* Machado, Oliveira and Fernandes (2009), severity 1.0, applied in linear RGB. */
const CVD: Record<'protanopia' | 'deuteranopia' | 'tritanopia', number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
}
export function simulate(hex: string, vision: Vision): string {
  if (vision === 'normal') return hex
  const v = linear(hex)
  const out =
    vision === 'achromatopsia'
      ? Array(3).fill(luminance(hex))
      : [0, 1, 2].map((r) => CVD[vision][r * 3]! * v[0] + CVD[vision][r * 3 + 1]! * v[1] + CVD[vision][r * 3 + 2]! * v[2])
  return rgbToHex(out.map((x: number) => toGamma(clamp(x)) * 255))
}

const n = (v: number, d: number) => String(+v.toFixed(d))
export const format = {
  hex: (hex: string) => hex.toUpperCase(),
  rgb: (hex: string) => `rgb(${hexToRgb(hex).join(' ')})`,
  hsl: (hex: string) => {
    const [h, s, l] = rgbToHsl(hexToRgb(hex))
    return `hsl(${n(h, 0)} ${n(s, 0)}% ${n(l, 0)}%)`
  },
  oklch: (hex: string) => {
    const [l, c, h] = hexToOklch(hex)
    return `oklch(${n(l * 100, 1)}% ${n(c, 3)} ${n(h, 1)})`
  },
}
export type Format = keyof typeof format

export function hexToCielab(hex: string): RGB {
  const [r, g, b] = linear(hex)
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
  const x = f((0.4123907993 * r + 0.3575843394 * g + 0.1804807884 * b) / 0.9504559271)
  const y = f(0.2126390059 * r + 0.7151686788 * g + 0.0721923154 * b)
  const z = f((0.0193308187 * r + 0.1191947798 * g + 0.9505321522 * b) / 1.0890577508)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** CIEDE2000 between two CIELAB colours. */
export function deltaE(p: RGB, q: RGB): number {
  const rad = Math.PI / 180
  const c7 = (c: number) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7))
  const g = 1 + 0.5 * (1 - c7((Math.hypot(p[1], p[2]) + Math.hypot(q[1], q[2])) / 2))
  const [a1, a2] = [p[1] * g, q[1] * g]
  const [c1, c2] = [Math.hypot(a1, p[2]), Math.hypot(a2, q[2])]
  const hue = (x: number, y: number) => (x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360)
  const [h1, h2] = [hue(a1, p[2]), hue(a2, q[2])]
  const grey = c1 * c2 === 0
  let dh = grey ? 0 : h2 - h1
  if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  const H = grey ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2
  const [L, C] = [(p[0] + q[0]) / 2, (c1 + c2) / 2]
  const t = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad)
  const l = (q[0] - p[0]) / (1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2))
  const c = (c2 - c1) / (1 + 0.045 * C)
  const h = (2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad)) / (1 + 0.015 * C * t)
  const twist = -Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * rad) * 2 * c7(C)
  return Math.sqrt(l * l + c * c + h * h + twist * c * h)
}
