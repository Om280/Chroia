import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import type { Color, SavedPalette, Source } from '@/lib/types'
import Dna from '@/pages/Dna'
import { useStudio } from '@/state/studio'
import { alone, braid, compareHref, parseSide } from './sides'

vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/lib/api', async (original) => {
  const real = await original<typeof import('@/lib/api')>()
  return { ...real, api: { ...real.api, palettes: vi.fn(), source: vi.fn(), compare: vi.fn() } }
})
const colors = (...hexes: string[]): Color[] => hexes.map((hex) => ({ hex, weight: 1 / hexes.length, locked: false }))
const A = colors('#101820', '#e0c090', '#aa3322')
const B = colors('#e2c493', '#121a22')

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  vi.mocked(api.source).mockResolvedValue({ id: 's1', title: 'Harbour', takes: [{ colors: A }], thumb_url: null } as unknown as Source)
  vi.mocked(api.palettes).mockResolvedValue([{ id: 'p1', name: 'Slate', colors: B, source_thumb_url: null } as unknown as SavedPalette])
  vi.mocked(api.compare).mockResolvedValue({ similarity: 0.724, distance: 0.1, shared: [{ a: 0, b: 1, delta_e: 1.2 }, { a: 1, b: 0, delta_e: 2 }], only_a: [2], only_b: [], a: A, b: B, summary: ['Both are quiet.'] })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })
const show = (path: string) => render(<MemoryRouter initialEntries={[path]}><Dna /></MemoryRouter>)

it('reads sides from the address', () => {
  expect(parseSide('current')).toEqual({ kind: 'current' })
  expect(parseSide('source:ab_1-2')).toEqual({ kind: 'source', id: 'ab_1-2' })
  expect(parseSide('palette:9')).toEqual({ kind: 'palette', id: '9' })
  for (const bad of [null, '', 'source:', 'board:1', 'source:a/../b', `palette:${'x'.repeat(65)}`]) expect(parseSide(bad)).toBeNull()
  expect(compareHref('source:1', 'current')).toBe('/dna?a=source%3A1&b=current')
})
it('lays a palette light to dark without gaps', () => {
  const s = alone(A)
  expect(s[1]!.from).toBe(0)
  expect(s[2]!.from).toBeCloseTo(s[1]!.to)
  expect(s[0]!.to).toBeCloseTo(1)
})
it('puts shared colours side by side between what each side keeps to itself', () => {
  const r = braid(A, B, { shared: [{ a: 0, b: 1, delta_e: 1 }, { a: 1, b: 0, delta_e: 2 }] })
  expect(r.a[0]).toEqual(r.b[1])
  expect(r.a[1]).toEqual(r.b[0])
  expect(r.a[2]!.from).toBe(0)
  expect(r.core[0]).toBeCloseTo(r.a[2]!.to)
  expect(r.core[1]).toBeCloseTo(1)
  const apart = braid(A, B, { shared: [] })
  expect(Math.min(...apart.b.map((s) => s.from))).toBeGreaterThan(Math.max(...apart.a.map((s) => s.to)))
})
it('compares both sides, then swaps them', async () => {
  show('/dna?a=source:s1&b=palette:p1')
  expect(await screen.findByText('72% alike')).toBeInTheDocument()
  expect(api.compare).toHaveBeenCalledWith({ source_id: 's1' }, { colors: B })
  expect(screen.getByText('Both are quiet.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Only in Harbour' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Swap sides' }))
  await waitFor(() => expect(api.compare).toHaveBeenLastCalledWith({ colors: B }, { source_id: 's1' }))
})
it('opens the shared colours in the Studio', async () => {
  show('/dna?a=source:s1&b=palette:p1')
  await screen.findByText('72% alike')
  fireEvent.click(screen.getByRole('button', { name: 'Open the shared colours in Studio' }))
  expect(useStudio.getState()).toMatchObject({ title: 'Harbour and Slate', source: null })
  expect(useStudio.getState().colors).toHaveLength(2)
})
it('starts from the current palette and says when a palette is gone', async () => {
  show('/dna?b=palette:nope')
  expect(await screen.findByText(/isn’t here any more/)).toBeInTheDocument()
  expect(api.compare).not.toHaveBeenCalled()
})
