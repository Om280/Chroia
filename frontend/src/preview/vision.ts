import { clamp, hexToRgb, oklabDistance, rgbToHex, type Vision } from '@/lib/color'

export type Deficiency = Exclude<Vision, 'normal'>
/* Same numbers as CVD in lib/color.ts, which does not export them; vision.test.ts fails if the two drift apart. */
const FULL: Record<Deficiency, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
}
export const DEFICIENCIES: { id: Deficiency; name: string; plain: string; partial: string }[] = [
  { id: 'deuteranopia', name: 'Deuteranopia', partial: 'Deuteranomaly', plain: 'Green is missing. The most common form, about 1 man in 16 to some degree.' },
  { id: 'protanopia', name: 'Protanopia', partial: 'Protanomaly', plain: 'Red is missing and looks darker. About 1 man in 50 to some degree.' },
  { id: 'tritanopia', name: 'Tritanopia', partial: 'Tritanomaly', plain: 'Blue is missing. Rare, and equally common in women and men.' },
  { id: 'achromatopsia', name: 'Achromatopsia', partial: 'Partial achromatopsia', plain: 'Only light and dark remain. About 1 person in 30,000.' },
]

/** Row-major 3x3 in linear RGB. Severity blends from normal vision (0) to the full deficiency (1). */
export const visionMatrix = (d: Deficiency, severity = 1) => FULL[d].map((m, i) => (i % 4 === 0 ? 1 - severity : 0) + m * severity)
export const filterValues = (d: Deficiency, severity = 1) => {
  const m = visionMatrix(d, severity).map((x) => +x.toFixed(6))
  return `${m.slice(0, 3).join(' ')} 0 0 ${m.slice(3, 6).join(' ')} 0 0 ${m.slice(6).join(' ')} 0 0 0 0 0 1 0`
}
export function see(hex: string, d: Deficiency, severity = 1): string {
  const rgb = hexToRgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  const m = visionMatrix(d, severity)
  return rgbToHex([0, 1, 2].map((r) => {
    const x = clamp(m[r * 3]! * rgb[0]! + m[r * 3 + 1]! * rgb[1]! + m[r * 3 + 2]! * rgb[2]!)
    return (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255
  }))
}

/** OKLab distances: below the first two swatches look alike, below the second they are hard to separate at a glance. */
export const SAME = 0.04
export const HARD = 0.08
export interface Clash { a: number; b: number; before: number; after: number; level: 'same' | 'hard' }
export function clashes(hexes: string[], d: Deficiency, severity = 1): Clash[] {
  const seen = hexes.map((h) => see(h, d, severity))
  const out: Clash[] = []
  for (let a = 0; a < hexes.length; a++)
    for (let b = a + 1; b < hexes.length; b++) {
      const after = oklabDistance(seen[a]!, seen[b]!)
      if (after < HARD) out.push({ a, b, before: oklabDistance(hexes[a]!, hexes[b]!), after, level: after < SAME ? 'same' : 'hard' })
    }
  return out.sort((x, y) => x.after - y.after)
}
