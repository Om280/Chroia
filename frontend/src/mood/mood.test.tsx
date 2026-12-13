import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError, api, getSession } from '@/lib/api'
import type { Session, Source, VibeBrief } from '@/lib/types'
import Mood from '@/pages/Mood'
import { useMood } from './store'

vi.mock('@/gl/Pigment', () => ({ Pigment: () => null }))
vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/lib/api', async (original) => {
  const real = await original<typeof import('@/lib/api')>()
  return { ...real, getSession: vi.fn(), api: { ...real.api, vibe: vi.fn(), presets: vi.fn(), surprise: vi.fn() } }
})

const brief: VibeBrief = { hues: [{ center: 240, width: 40, weight: 0.8, label: 'blue' }], saturation: [0.02, 0.09], brightness: [0.2, 0.6], temperature: -0.5, moods: ['calm'], harmony: 'analogous', contrast: 'soft', matched: [{ term: 'rain', effect: 'cooler, less chroma' }], engine: 'lexicon', confidence: 0.8 }
const source = (title: string, b: Partial<VibeBrief> = {}): Source => ({ id: title, kind: 'vibe', title, created_at: '', thumb_url: null, fidelity: 1, count: 6, analysis: null, pinterest: null, brief: { ...brief, ...b }, takes: [{ id: 't', title: 'Composed', interpretation: 'composed', rationale: 'Why.', colors: [{ hex: '#203040', weight: 1, locked: false }] }] })
const session = (llm_available: boolean) => vi.mocked(getSession).mockResolvedValue({ llm_available } as Session)
const show = (path = '/mood') => render(<StrictMode><MemoryRouter initialEntries={[path]}><Mood /></MemoryRouter></StrictMode>)
const field = () => screen.getByRole('textbox')

beforeEach(() => {
  useMood.setState({ text: '', source: null, visit: null })
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })) as never
  window.scrollTo = vi.fn() as never
  Element.prototype.scrollIntoView = vi.fn()
  session(false)
  vi.mocked(api.presets).mockResolvedValue([{ id: 'fog', label: 'Harbour fog', text: 'Fog over a harbour', group: 'Place', preview: ['#8899aa', '#101820'] }])
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('submits with Ctrl+Enter and shows how the words were read', async () => {
  vi.mocked(api.vibe).mockResolvedValue(source('Rain'))
  show()
  fireEvent.change(field(), { target: { value: '  rain on slate ' } })
  fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
  expect(api.vibe).toHaveBeenCalledWith({ text: 'rain on slate' })
  expect(await screen.findByText('rain')).toBeInTheDocument()
  expect(screen.getByText('cooler, less chroma')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open Composed in the Studio' })).toBeInTheDocument()
})
it('keeps the last result until the next arrives, and when the next fails', async () => {
  vi.mocked(api.vibe).mockResolvedValueOnce(source('First'))
  show()
  fireEvent.change(field(), { target: { value: 'first words' } })
  fireEvent.click(screen.getByRole('button', { name: 'Compose five palettes' }))
  await screen.findByRole('heading', { name: 'First' })
  let fail!: (e: unknown) => void
  vi.mocked(api.vibe).mockReturnValueOnce(new Promise((_, no) => { fail = no }))
  fireEvent.click(screen.getByRole('button', { name: 'Compose again' }))
  expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument()
  fail(new ApiError('x', 'The engine stopped.', 500))
  expect(await screen.findByText('The engine stopped.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument()
})
it('runs ?text= once, even in StrictMode', async () => {
  vi.mocked(api.vibe).mockResolvedValue(source('Linked'))
  show('/mood?text=winter%20sun')
  await screen.findByRole('heading', { name: 'Linked' })
  expect(field()).toHaveValue('winter sun')
  expect(api.vibe).toHaveBeenCalledTimes(1)
})
it('admits when nothing was understood', async () => {
  vi.mocked(api.vibe).mockResolvedValue(source('Guess', { matched: [], confidence: 0 }))
  show('/mood?text=qwerty')
  expect(await screen.findByText(/so this is a guess/)).toBeInTheDocument()
})
it('fills the text from a preset without running it, and needs three characters', async () => {
  show()
  expect(screen.getByRole('button', { name: 'Compose five palettes' })).toBeDisabled()
  fireEvent.click(await screen.findByRole('button', { name: 'Harbour fog' }))
  expect(field()).toHaveValue('Fog over a harbour')
  expect(api.vibe).not.toHaveBeenCalled()
})
it('offers the language model only when there is one', async () => {
  session(true)
  vi.mocked(api.vibe).mockResolvedValue(source('LLM'))
  show()
  fireEvent.click(await screen.findByRole('switch'))
  fireEvent.change(field(), { target: { value: 'rain' } })
  fireEvent.click(screen.getByRole('button', { name: 'Compose five palettes' }))
  await waitFor(() => expect(api.vibe).toHaveBeenCalledWith({ text: 'rain', use_llm: true }))
  cleanup()
  session(false)
  show()
  expect(screen.queryByRole('switch')).toBeNull()
})
it('surprises with the last click, keeps focus, and gives the own words back on undo', async () => {
  const land: ((v: { text: string }) => void)[] = []
  vi.mocked(api.surprise).mockImplementation(() => new Promise((ok) => { land.push(ok) }))
  show()
  fireEvent.change(field(), { target: { value: 'my own words' } })
  const button = screen.getByRole('button', { name: 'Surprise me' })
  button.focus()
  fireEvent.click(button)
  fireEvent.click(button)
  await act(async () => { land[1]!({ text: 'Second sentence' }) })
  await act(async () => { land[0]!({ text: 'First sentence' }) })
  expect(field()).toHaveValue('Second sentence')
  expect(screen.getByRole('status')).toHaveTextContent('Second sentence')
  expect(button).toHaveFocus()
  expect(api.vibe).not.toHaveBeenCalled()
  fireEvent.keyDown(field(), { key: 'z', ctrlKey: true })
  expect(field()).toHaveValue('my own words')
})
it('lets typing win over a surprise on its way, and offers to try a failed one again', async () => {
  let land!: (v: { text: string }) => void
  vi.mocked(api.surprise).mockReturnValueOnce(new Promise((ok) => { land = ok }))
  show()
  const button = screen.getByRole('button', { name: 'Surprise me' })
  fireEvent.click(button)
  fireEvent.change(field(), { target: { value: 'typed since' } })
  await act(async () => { land({ text: 'Too late' }) })
  expect(field()).toHaveValue('typed since')
  vi.mocked(api.surprise).mockRejectedValueOnce(new ApiError('x', 'The engine stopped.', 500)).mockResolvedValueOnce({ text: 'Here now' })
  fireEvent.click(button)
  expect(await screen.findByText('The engine stopped.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(field()).toHaveValue('Here now'))
})
it('listens quietly while someone types, and never over an explicit request', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(api.vibe).mockResolvedValue(source('Heard'))
    show()
    fireEvent.change(field(), { target: { value: 'rain on slate' } })
    await act(() => vi.advanceTimersByTimeAsync(700))
    expect(api.vibe).toHaveBeenCalledExactlyOnceWith({ text: 'rain on slate', preview: true })
    expect(screen.getByText('Understood so far: rain')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Heard' })).toBeNull()
    fireEvent.change(field(), { target: { value: 'rain on slate at night' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compose five palettes' }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(api.vibe).toHaveBeenCalledTimes(2)
    expect(api.vibe).toHaveBeenLastCalledWith({ text: 'rain on slate at night' })
  } finally { vi.useRealTimers() }
})