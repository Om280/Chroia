import { expect, test } from 'vitest'
import { hexToOklch, oklabDistance } from '@/lib/color'
import { background, flatten, locate, mix, presets, ramp, START, toCss, toSvg, type Gradient } from './gradient'

const g = (p: Partial<Gradient> = {}): Gradient => ({
  ...START, points: [{ key: 'p', id: null, hex: '#ff0000', x: 20, y: 30 }, { key: 'q', id: null, hex: '#0000ff', x: 80, y: 70 }],
  stops: [{ key: 'b', id: null, hex: '#0000ff', at: 100 }, { key: 'a', id: null, hex: '#ff0000', at: 0 }], ...p,
})

test('mixing keeps the ends and follows the hue direction asked for', () => {
  for (const space of ['oklch', 'oklab', 'srgb'] as const) {
    expect(oklabDistance(mix('#e2582d', '#2f6d80', 0, space), '#e2582d')).toBeLessThan(0.005)
    expect(oklabDistance(mix('#e2582d', '#2f6d80', 1, space), '#2f6d80')).toBeLessThan(0.005)
  }
  const short = hexToOklch(mix('#ff0000', '#0000ff', 0.5, 'oklch', 'shorter'))[2]
  const long = hexToOklch(mix('#ff0000', '#0000ff', 0.5, 'oklch', 'longer'))[2]
  expect(Math.abs(short - long)).toBeGreaterThan(120)
  // A grey has no hue of its own, so the mix stays on the colour's hue.
  expect(hexToOklch(mix('#808080', '#ff0000', 0.5, 'oklch'))[2]).toBeCloseTo(hexToOklch('#ff0000')[2], 0)
})

test('css sorts stops, names the space and gives a fallback first', () => {
  const css = toCss(g({ space: 'oklch', hue: 'longer', angle: 45 }))
  const [first, second] = css.split('\n')
  expect(first).toMatch(/^background: linear-gradient\(45deg, #ff0000 0%/)
  expect(first).not.toContain(' in ')
  expect(second).toBe('background: linear-gradient(45deg in oklch longer hue, #ff0000 0%, #0000ff 100%);')
  expect(background(g({ kind: 'radial', cx: 20, cy: 30 })).modern).toContain('radial-gradient(circle farthest-corner at 20% 30% in oklab,')
  expect(background(g({ kind: 'mesh' })).modern).toMatch(/^radial-gradient\(circle at 20% 30% in oklab, #ff0000 0%, #ff000000 [\d.]+%\), #0000ff$/)
})

test('hard stops meet halfway, and a joined conic ends where it began', () => {
  expect(flatten(g({ hard: true })).map((s) => s.at)).toEqual([0, 50, 50, 100])
  const r = ramp(g({ kind: 'conic' }), 64)
  expect(r[0]).toBe('#ff0000')
  expect(r.at(-1)).toBe('#ff0000')
  const hard = ramp(g({ hard: true }), 11)
  expect(hard[2]).toBe('#ff0000')
  expect(hard[8]).toBe('#0000ff')
})

test('pixel geometry matches css', () => {
  expect(locate(g({ angle: 90 }), 0, 50, 200, 100)).toBeCloseTo(0)
  expect(locate(g({ angle: 180 }), 70, 100, 200, 100)).toBeCloseTo(1)
  expect(locate(g({ angle: 45 }), 0, 100, 100, 100)).toBeCloseTo(0)
  expect(locate(g({ kind: 'radial' }), 200, 0, 200, 100)).toBeCloseTo(1)
  expect(locate(g({ kind: 'conic', angle: 0 }), 150, 50, 200, 100)).toBeCloseTo(0.25)
})

test('svg export and presets work for the smallest and largest palettes', () => {
  expect(toSvg(g({ angle: 90 }), 400, 200)).toContain('x1="0" y1="100" x2="400" y2="100"')
  for (const n of [2, 12]) {
    const colors = Array.from({ length: n }, (_, i) => ({ id: `${i}`, hex: `#${(i * 20 + 10).toString(16).padStart(2, '0').repeat(3)}`, weight: 1 / n }))
    for (const { g: p } of presets(colors)) {
      expect(p.stops.length).toBeGreaterThanOrEqual(2)
      expect(p.points.length).toBeLessThanOrEqual(16)
      expect(toCss(p)).not.toMatch(/undefined|NaN/)
    }
  }
})
