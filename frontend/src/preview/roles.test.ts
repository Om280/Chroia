import { beforeEach, expect, test, vi } from 'vitest'
import { contrast, oklabDistance, oklchToHex } from '@/lib/color'
import { AA, assignRoles, isDark, resolveRoles, SERIES_FLOOR, useRoleStore, type Ground, type Roles } from './roles'

let seed = 7
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const palette = (n: number) => {
  const mode = Math.floor(rnd() * 4)
  const hue = rnd() * 360
  return Array.from({ length: n }, (_, i) => {
    const l = mode === 1 ? 0.8 + rnd() * 0.18 : mode === 2 ? rnd() * 0.4 : rnd()
    const hex = oklchToHex(l, mode === 3 ? rnd() * 0.02 : rnd() * 0.3, mode === 0 ? rnd() * 360 : hue + rnd() * 30)
    return { id: `c${i}`, hex, weight: 1 / n }
  })
}
const legibleEverywhere = (r: Roles) => {
  for (const [fg, bg] of [[r.text, r.bg], [r.text, r.surface], [r.muted, r.bg], [r.muted, r.surface], [r.onPrimary, r.primary], [r.onAccent, r.accent]] as const)
    expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(AA)
}
const random = Array.from({ length: 132 }, (_, i) => palette(2 + (i % 11)))
const edge = [['#808080', '#818181'], ['#000000', '#ffffff'], ['#ff00c8', '#39ff88', '#00e5e5'], ['#777777', '#777777'], ['#ffffff', '#fefefe'], ['#000000', '#010101'], ['#ff3b30', '#141414']].map((p) =>
  p.map((hex, i) => ({ id: `c${i}`, hex, weight: 0.5 })),
)
const palettes = [...random, ...edge]

vi.setConfig({ testTimeout: 30_000 })
beforeEach(() => useRoleStore.getState().reset())

test('every text role is legible for any palette, on either ground', () => {
  for (const p of palettes)
    for (const ground of ['auto', 'light', 'dark'] as Ground[]) {
      const r = assignRoles(p, { ground })
      legibleEverywhere(r)
      if (ground !== 'auto') expect(isDark(r.bg)).toBe(ground === 'dark')
      expect(oklabDistance(r.primary, r.bg)).toBeGreaterThan(0.1)
    }
})

test('automatic text stays legible whichever palette colour becomes the background, primary or accent', () => {
  for (const p of palettes)
    for (const c of p.slice(0, 3)) legibleEverywhere(assignRoles(p, { fixed: { bg: c.hex, primary: p[0]!.hex, accent: c.hex } }))
})

test('chart series are distinct and visible on the surface', () => {
  for (const p of palettes) {
    const { series, surface } = assignRoles(p)
    expect(series.length).toBeGreaterThanOrEqual(4)
    series.forEach((a, i) => {
      expect(contrast(a, surface)).toBeGreaterThanOrEqual(1.95)
      series.slice(i + 1).forEach((b) => expect(oklabDistance(a, b), `${series}`).toBeGreaterThanOrEqual(SERIES_FLOOR * 0.95))
    })
  }
})

test('a palette with paper, ink and one strong colour is used as it is', () => {
  const r = assignRoles(['#f1ead9', '#0e2440', '#e2582d'].map((hex) => ({ hex, weight: 1 / 3 })))
  expect(r).toMatchObject({ bg: '#f1ead9', text: '#0e2440', primary: '#e2582d' })
})

test('a chosen colour is kept even when hard to read, until the person asks to fix it', () => {
  const colors = [{ id: 'a', hex: '#f5f4f1', weight: 0.5 }, { id: 'b', hex: '#f7d070', weight: 0.2 }, { id: 'c', hex: '#141414', weight: 0.3 }]
  const s = useRoleStore.getState()
  s.pick('text', 'b')
  expect(resolveRoles(colors, useRoleStore.getState()).text).toBe('#f7d070')
  s.ease('text')
  const r = resolveRoles(colors, useRoleStore.getState())
  expect(contrast(r.text, r.bg)).toBeGreaterThanOrEqual(AA)
})

test('choices follow the colour id through edits, fall back when it is removed, and reset', () => {
  const s = useRoleStore.getState()
  const colors = palette(5)
  s.pick('primary', 'c2')
  const edited = colors.map((c) => (c.id === 'c2' ? { ...c, hex: '#123456' } : c))
  expect(resolveRoles(edited, useRoleStore.getState()).primary).toBe('#123456')
  const gone = colors.filter((c) => c.id !== 'c2')
  expect(resolveRoles(gone, useRoleStore.getState())).toEqual(assignRoles(gone))
  s.reset()
  expect(resolveRoles(colors, useRoleStore.getState())).toEqual(assignRoles(colors))
})

test('fixing an unreadable surface makes text legible on it', () => {
  const colors = [{ id: 'a', hex: '#f1ead9', weight: 0.5 }, { id: 'b', hex: '#0e2440', weight: 0.3 }, { id: 'c', hex: '#2f6d80', weight: 0.2 }]
  const s = useRoleStore.getState()
  s.pick('surface', 'b')
  let r = resolveRoles(colors, useRoleStore.getState())
  expect(r.surface).toBe('#0e2440')
  expect(contrast(r.text, r.surface)).toBeLessThan(AA)
  s.ease('surface')
  r = resolveRoles(colors, useRoleStore.getState())
  expect(contrast(r.text, r.surface)).toBeGreaterThanOrEqual(AA)
})
