import { describe, expect, it } from 'vitest'
import { entries, fileSlug, toCss, toTailwind3, toTailwind4, toTokens, toValues } from './export'

const c = (hex: string, name: string | null = null) => ({ hex, name, weight: 0.25, locked: false })
const palette = [c('#e2582d', 'Crème brûlée'), c('#0e2440', 'creme  brulee!'), c('#ffffff', '紙'), c('#000000', 'creme-brulee-2')]

describe('export', () => {
  it('makes safe slugs that never repeat', () => {
    expect(entries(palette).map((e) => e.slug)).toEqual(['creme-brulee', 'creme-brulee-2', 'colour-3', 'creme-brulee-2-2'])
    expect(fileSlug('../Evening / Harbour')).toBe('evening-harbour')
    expect(fileSlug('夜')).toBe('palette')
  })
  it('writes CSS variables, and a title cannot break out of its comment', () => {
    const css = toCss(palette, 'x */ body { color: red')
    expect(css).toContain('--color-creme-brulee: #e2582d;')
    expect(css.match(/\*\//g)).toHaveLength(1)
  })
  it('writes DTCG tokens', () => {
    const t = JSON.parse(toTokens(palette, 'Evening'))
    expect(t.evening.$type).toBe('color')
    expect(t.evening['creme-brulee']).toEqual({ $value: { colorSpace: 'srgb', components: [0.8863, 0.3451, 0.1765], alpha: 1, hex: '#e2582d' }, $description: 'Crème brûlée' })
  })
  it('writes both Tailwind shapes', () => {
    expect(toTailwind4(palette, 'a')).toMatch(/@theme \{\n {2}--color-creme-brulee: #e2582d;/)
    const mod = { exports: {} as { theme: { extend: { colors: Record<string, string> } } } }
    new Function('module', toTailwind3(palette, 'a'))(mod)
    expect(mod.exports.theme.extend.colors['colour-3']).toBe('#ffffff')
  })
  it('lists values', () => {
    expect(toValues(palette, 'hex').split('\n')[0]).toBe('#E2582D')
    expect(toValues(palette, 'rgb')).toContain('rgb(14 36 64)')
  })
})
