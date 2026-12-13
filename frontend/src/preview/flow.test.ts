import { expect, test } from 'vitest'
import { Flow } from './flow'
import { presets, scatter } from './gradient'

const colors = ['#0e2440', '#2f6d80', '#e2582d', '#e9b44c', '#f1ead9'].map((hex, i) => ({ id: String(i), hex, weight: 0.2 }))
const all = presets(colors)
const settle = (f: Flow) => { for (let i = 0; i < 1200; i++) if (f.step(1 / 60)) return i; return -1 }

test('a new preset starts from what is on screen and comes to rest on exactly what was asked for', () => {
  for (const a of all) for (const b of all) {
    const f = new Flow(a.g)
    expect(settle(f)).toBeGreaterThanOrEqual(0)
    const before = f.now()
    f.aim(b.g)
    const after = f.now()
    expect(after.angle).toBe(before.angle)
    expect(after.stops[0]!.hex).toBe(before.stops[0]!.hex)
    expect(after.stops[0]!.at).toBeCloseTo(before.stops[0]!.at, 5)
    expect(settle(f)).toBeGreaterThanOrEqual(0)
    const end = f.now()
    b.g.stops.forEach((s, i) => expect(end.stops[i]!.at).toBeCloseTo(s.at, 0))
    expect(f.now(true)).toBe(b.g)
  }
})

test('the dial takes the short way past north', () => {
  const f = new Flow({ ...all[0]!.g, angle: 350 })
  f.aim({ ...all[0]!.g, angle: 10 })
  for (let i = 0; i < 12; i++) f.step(1 / 60)
  expect(f.now().angle).toBeGreaterThan(350)
})

test('drifting points never rest, stay near home, and move aside for a fast one', () => {
  const g = { ...all[1]!.g, points: scatter(colors) }
  const f = new Flow(g)
  f.drift = true
  for (let i = 0; i < 600; i++) expect(f.step(1 / 60)).toBe(false)
  f.now().points.forEach((p, i) => expect(Math.hypot(p.x - g.points[i]!.x, p.y - g.points[i]!.y)).toBeLessThan(16))
  f.held = g.points[0]!.key
  f.aim({ ...g, points: g.points.map((p, i) => (i ? p : { ...p, x: g.points[1]!.x, y: g.points[1]!.y })) })
  for (let i = 0; i < 300; i++) f.step(1 / 60)
  expect(f.now().points.every((p) => Number.isFinite(p.x) && Math.abs(p.x) < 200)).toBe(true)
})
