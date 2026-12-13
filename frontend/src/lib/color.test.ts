import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import fixture from '../../../shared/color-names.json'
import { namePalette } from './names'
import { contrast, deltaE, format, hexToCielab, hexToOklch, hexToRgb, hslToHex, maxChroma, oklchToHex, parseHex, readableOn, rgbToHex, rgbToHsl, shiftTemperature, simulate, type Vision } from './color'

const FILE = '../shared/color-fixtures.json'
interface Fixtures {
  colors: { hex: string; rgb: number[]; hsl: number[]; oklch: number[]; vision: Partial<Record<Vision, string>> }[]
  pairs: { a: string; b: string; contrast: number; delta_e: number }[]
}
/** Smallest way round the hue circle. */
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

describe.skipIf(!existsSync(FILE))('the Rust engine and this file agree', () => {
  const { colors, pairs }: Fixtures = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { colors: [], pairs: [] }
  it('has fixtures', () => {
    expect(colors.length).toBeGreaterThan(0)
    expect(pairs.length).toBeGreaterThan(0)
  })
  it('converts every colour the same way', () => {
    for (const c of colors) {
      expect(hexToRgb(c.hex), c.hex).toEqual(c.rgb)
      const hsl = rgbToHsl(c.rgb)
      if (c.hsl[1]! > 0.5) expect(turn(hsl[0], c.hsl[0]!), c.hex).toBeLessThan(0.1)
      expect(hsl[1], c.hex).toBeCloseTo(c.hsl[1]!, 1)
      expect(hsl[2], c.hex).toBeCloseTo(c.hsl[2]!, 1)
      const lch = hexToOklch(c.hex)
      expect(lch[0], c.hex).toBeCloseTo(c.oklch[0]!, 3)
      expect(lch[1], c.hex).toBeCloseTo(c.oklch[1]!, 3)
      if (c.oklch[1]! > 0.01) expect(turn(lch[2], c.oklch[2]!), c.hex).toBeLessThan(0.3)
    }
  })
  it('simulates vision the same way, within one step per channel', () => {
    for (const c of colors)
      for (const [vision, want] of Object.entries(c.vision)) {
        const got = hexToRgb(simulate(c.hex, vision as Vision))
        hexToRgb(want).forEach((v, i) => expect(Math.abs(v - got[i]!), `${c.hex} ${vision}`).toBeLessThanOrEqual(1))
      }
  })
  it('measures contrast the same way', () => {
    for (const p of pairs) expect(contrast(p.a, p.b), `${p.a} ${p.b}`).toBeCloseTo(p.contrast, 2)
  })
  it('measures difference the same way', () => {
    for (const p of pairs) expect(deltaE(hexToCielab(p.a), hexToCielab(p.b)), `${p.a} ${p.b}`).toBeCloseTo(p.delta_e, 2)
  })
  it('names colours as the backend does', () => {
    for (const c of fixture.cases) expect(namePalette(c.hexes.map((hex) => ({ hex })))).toEqual(c.names)
  })
})

describe('colour maths', () => {
  const samples = ['#000000', '#ffffff', '#808080', '#e2582d', '#0e2440', '#00ff00', '#0000ff', '#ffef00', '#f1ead9', '#010203']
  it('round-trips through OKLCH, HSL and RGB', () => {
    for (const hex of samples) {
      expect(oklchToHex(...hexToOklch(hex))).toBe(hex)
      expect(hslToHex(...rgbToHsl(hexToRgb(hex)))).toBe(hex)
      expect(rgbToHex(hexToRgb(hex))).toBe(hex)
    }
  })
  it('maps colours outside sRGB by giving up chroma, not hue or lightness', () => {
    const [l, c, h] = hexToOklch(oklchToHex(0.6, 0.4, 145))
    expect(l).toBeCloseTo(0.6, 2)
    expect(c).toBeCloseTo(maxChroma(0.6, 145), 2)
    expect(turn(h, 145)).toBeLessThan(1)
  })
  it('knows the WCAG anchors', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#767676', '#ffffff')).toBeGreaterThan(4.5)
    expect(readableOn('#f1ead9')).toBe('#141414')
    expect(readableOn('#0e2440')).toBe('#ffffff')
  })
  it('parses and formats', () => {
    expect(parseHex(' #FA0 ')).toBe('#ffaa00')
    expect(parseHex('12345')).toBeNull()
    expect(format.rgb('#e2582d')).toBe('rgb(226 88 45)')
    expect(format.hsl('#e2582d')).toBe('hsl(14 76% 53%)')
    expect(format.oklch('#ffffff')).toMatch(/^oklch\(100% 0 /)
  })
  it('leaves a colour alone at zero temperature and warms or cools it otherwise', () => {
    expect(shiftTemperature('#808080', 0)).toBe('#808080')
    const [warm, cool] = [hexToRgb(shiftTemperature('#808080', 1)), hexToRgb(shiftTemperature('#808080', -1))]
    expect(warm[0]).toBeGreaterThan(warm[2])
    expect(cool[2]).toBeGreaterThan(cool[0])
  })
})
