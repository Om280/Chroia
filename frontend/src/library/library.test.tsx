import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError, api } from '@/lib/api'
import type { SavedPalette } from '@/lib/types'
import Library from '@/pages/Library'
import { Toasts } from '@/ui/toast'
import { dayLabel, pick, visible } from './logic'

vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/lib/api', async (original) => {
  const real = await original<typeof import('@/lib/api')>()
  return { ...real, api: { ...real.api, palettes: vi.fn(), collections: vi.fn(), updatePalette: vi.fn(), deletePalette: vi.fn(), history: vi.fn() } }
})

const palette = (id: string, over: Partial<SavedPalette> = {}): SavedPalette => ({ id, name: `Palette ${id}`, colors: [{ hex: '#203040', weight: 1, locked: false }], source_id: null, source_kind: null, source_title: null, source_thumb_url: null, collection_id: null, note: '', created_at: '', updated_at: '', ...over })
const show = (path = '/library') => render(<MemoryRouter initialEntries={[path]}><Library /><Toasts /></MemoryRouter>)

beforeEach(() => {
  vi.mocked(api.palettes).mockResolvedValue([palette('1'), palette('2', { collection_id: 'c' })])
  vi.mocked(api.collections).mockResolvedValue([{ id: 'c', name: 'Autumn', palette_count: 1, created_at: '' }])
  vi.mocked(api.deletePalette).mockResolvedValue()
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

it('renames in place, and puts the name back when saving fails', async () => {
  vi.mocked(api.updatePalette).mockResolvedValueOnce(palette('1'))
  show()
  const name = await screen.findByLabelText('Name of Palette 1')
  fireEvent.change(name, { target: { value: ' Slate ' } })
  fireEvent.blur(name)
  expect(api.updatePalette).toHaveBeenCalledWith('1', { name: 'Slate' })
  vi.mocked(api.updatePalette).mockRejectedValueOnce(new ApiError('x', 'No', 500))
  const again = await screen.findByLabelText('Name of Slate')
  fireEvent.change(again, { target: { value: 'Other' } })
  fireEvent.blur(again)
  expect(await screen.findByLabelText('Name of Slate')).toHaveValue('Slate')
})
it('ignores an empty name', async () => {
  show()
  const name = await screen.findByLabelText('Name of Palette 1')
  fireEvent.change(name, { target: { value: '  ' } })
  fireEvent.blur(name)
  expect(name).toHaveValue('Palette 1')
  expect(api.updatePalette).not.toHaveBeenCalled()
})
it('deletes only after the chance to undo has passed', async () => {
  show()
  await screen.findByLabelText('Name of Palette 1')
  vi.useFakeTimers()
  fireEvent.click(screen.getByRole('button', { name: 'Delete Palette 1' }))
  expect(screen.queryByLabelText('Name of Palette 1')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await act(() => vi.advanceTimersByTimeAsync(8000))
  expect(screen.getByLabelText('Name of Palette 1')).toBeInTheDocument()
  expect(api.deletePalette).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete Palette 1' }))
  await act(() => vi.advanceTimersByTimeAsync(8000))
  expect(api.deletePalette).toHaveBeenCalledWith('1')
})
it('brings a palette back when undo is pressed after leaving and returning', async () => {
  const page = (key: string) => <MemoryRouter><Library key={key} /><Toasts /></MemoryRouter>
  const { rerender } = render(page('a'))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Palette 1' }))
  rerender(page('b'))
  await screen.findByLabelText('Name of Palette 2')
  expect(screen.queryByLabelText('Name of Palette 1')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByLabelText('Name of Palette 1')).toBeInTheDocument()
})
it('filters by collection and offers to compare two', async () => {
  show()
  fireEvent.click(await screen.findByLabelText('Compare Palette 1'))
  fireEvent.click(screen.getByLabelText('Compare Palette 2'))
  expect(screen.getByRole('link', { name: 'Compare in DNA' })).toHaveAttribute('href', '/dna?a=palette%3A1&b=palette%3A2')
  fireEvent.click(screen.getByRole('button', { name: /Autumn/ }))
  expect(screen.queryByLabelText('Name of Palette 1')).toBeNull()
  expect(screen.getByLabelText('Name of Palette 2')).toBeInTheDocument()
})
it('shows the ways to start when there is no history', async () => {
  vi.mocked(api.history).mockResolvedValue({ items: [], next: null })
  show('/library?tab=history')
  expect(await screen.findByRole('link', { name: /Describe a mood/ })).toHaveAttribute('href', '/mood')
})
it('picks at most two, names days and searches', () => {
  expect(pick(['a', 'b'], 'c')).toEqual(['b', 'c'])
  expect(pick(['a', 'b'], 'a')).toEqual(['b'])
  const now = new Date(2026, 11, 12, 9)
  expect(dayLabel(new Date(2026, 11, 12, 1).toISOString(), now)).toBe('Today')
  expect(dayLabel(new Date(2026, 11, 11, 23).toISOString(), now)).toBe('Yesterday')
  expect(dayLabel(new Date(2025, 2, 3).toISOString(), now)).toBe('3 March 2025')
  const list = [palette('1'), palette('2', { collection_id: 'c' })]
  expect(visible(list, '', '')).toEqual([list[0]])
  expect(visible(list, null, '#2030')).toHaveLength(2)
  expect(visible(list, null, 'palette 2')).toEqual([list[1]])
})
