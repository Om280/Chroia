import { expect, test } from 'vitest'
import { oklabDistance, simulate } from '@/lib/color'
import { clashes, DEFICIENCIES, filterValues, see } from './vision'

const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#e2582d', '#2f6d80', '#f1ead9', '#777777', '#000000', '#ffffff']

test('full severity matches the shared colour maths, and none is normal vision', () => {
  for (const { id } of DEFICIENCIES)
    for (const c of COLORS) {
      expect(see(c, id)).toBe(simulate(c, id))
      expect(see(c, id, 0)).toBe(c)
    }
})

test('the SVG filter gets twenty values that leave white and alpha alone', () => {
  for (const { id } of DEFICIENCIES) {
    const v = filterValues(id, 0.6).split(' ').map(Number)
    expect(v).toHaveLength(20)
    for (const r of [0, 1, 2]) expect(v[r * 5]! + v[r * 5 + 1]! + v[r * 5 + 2]!).toBeCloseTo(1, 3)
    expect(v.slice(15)).toEqual([0, 0, 0, 1, 0])
  }
})

test('flags red and green that merge for deuteranopia but not for normal vision', () => {
  const [hit] = clashes(['#b0563c', '#7a6f2c', '#0e2440'], 'deuteranopia')
  expect(hit).toMatchObject({ a: 0, b: 1 })
  expect(hit!.before).toBeGreaterThan(0.1)
  expect(hit!.after).toBeCloseTo(oklabDistance(simulate('#b0563c', 'deuteranopia'), simulate('#7a6f2c', 'deuteranopia')), 5)
  expect(clashes(['#000000', '#ffffff'], 'achromatopsia')).toEqual([])
})
