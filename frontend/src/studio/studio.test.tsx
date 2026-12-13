import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import { namePalette } from '@/lib/names'
import type { Color } from '@/lib/types'
import { endGesture, useStudio } from '@/state/studio'
import { Columns } from './Columns'
import { Inspector } from './Inspector'
import { RegenerateButton } from './Rail'
import { useShortcuts } from './shortcuts'
import { applyHarmony, keepLocked, readColour } from './util'

vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: { regenerate: vi.fn(), harmony: vi.fn(), report: vi.fn(), variations: vi.fn() } }))
// Accessible-name queries over the whole editor are slow in jsdom on a busy machine.
vi.setConfig({ testTimeout: 30_000 })
const regenerate = vi.mocked(api.regenerate)
const s = () => useStudio.getState()
const hexes = () => s().colors.map((c) => c.hex)
const second = namePalette(useStudio.getInitialState().colors)[1]!

function Editor() {
  useShortcuts()
  return <><RegenerateButton /><Columns wide /><Inspector /></>
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  localStorage.clear()
  endGesture()
  useStudio.setState(useStudio.getInitialState(), true)
  regenerate.mockReset()
  regenerate.mockImplementation(async ({ colors }) => ({ colors: colors.map((c) => ({ ...c, hex: '#123456' })) }))
})

afterEach(cleanup)

describe('editor', () => {
  it('locks a colour and regenerates around it', async () => {
    const user = userEvent.setup()
    render(<Editor />)
    await user.click(screen.getByLabelText(`Lock ${second}`))
    expect(screen.getByLabelText(`Unlock ${second}`)).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByText('Regenerate'))
    await waitFor(() => expect(hexes()).toEqual(['#123456', '#2f6d80', '#123456', '#123456', '#123456']))
  })

  it('treats arrow keys on a slider as a live change until the key is released', () => {
    render(<Editor />)
    const hue = screen.getByLabelText('Hue')
    fireEvent.keyDown(hue, { key: 'Tab' })
    expect(document.documentElement.dataset.live).toBeUndefined()
    fireEvent.keyDown(hue, { key: 'ArrowRight' })
    expect(document.documentElement.dataset.live).toBe('')
    fireEvent.keyUp(hue, { key: 'ArrowRight' })
    expect(document.documentElement.dataset.live).toBeUndefined()
  })

  it('reads a messy hex, and refuses nonsense without touching the colour', async () => {
    const user = userEvent.setup()
    render(<Editor />)
    const field = screen.getByLabelText('HEX value')
    await user.clear(field)
    await user.type(field, '  fa0; {Enter}')
    expect(hexes()[0]).toBe('#ffaa00')
    await user.clear(field)
    await user.type(field, 'reddish{Enter}')
    expect(hexes()[0]).toBe('#ffaa00')
    expect(screen.getByRole('alert')).toHaveTextContent('Try #E2582D')
  })

  it('keeps the hue while brightness passes through black', () => {
    act(() => s().select(s().colors[2]!.id))
    render(<Editor />)
    const before = screen.getByLabelText('Hue')
    const hue = (before as HTMLInputElement).value
    const light = screen.getByLabelText('Brightness')
    fireEvent.change(light, { target: { value: '0' } })
    expect(hexes()[2]).toBe('#000000')
    fireEvent.change(light, { target: { value: '60' } })
    expect((screen.getByLabelText('Hue') as HTMLInputElement).value).toBe(hue)
    expect(s().past).toHaveLength(1)
  })

  it('gives the exact colour back when temperature returns to zero', () => {
    render(<Editor />)
    const t = screen.getByLabelText('Temperature')
    for (const value of ['0.4', '0.9', '-0.6']) fireEvent.change(t, { target: { value } })
    expect(hexes()[0]).not.toBe('#0e2440')
    fireEvent.change(t, { target: { value: '0' } })
    expect(hexes()[0]).toBe('#0e2440')
  })

  it('works from the keyboard', async () => {
    const user = userEvent.setup()
    render(<Editor />)
    const start = hexes()
    await user.keyboard('{ArrowRight}')
    expect(s().selectedId).toBe(s().colors[1]!.id)
    await user.keyboard('{Alt>}{ArrowRight}{ArrowRight}{/Alt}')
    expect(hexes()).toEqual([start[0], start[2], start[3], start[1], start[4]])
    await user.keyboard('{Control>}z{/Control}')
    expect(hexes()).toEqual([start[0], start[2], start[1], start[3], start[4]])
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}l')
    expect(s().colors[3]!.locked).toBe(true)
    await user.keyboard('{Delete}')
    expect(hexes()).toEqual([start[0], start[2], start[3], start[4]])
    await user.keyboard(' ')
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(1))
  })

  it('leaves keys alone while typing, and Space to a focused button', async () => {
    const user = userEvent.setup()
    render(<Editor />)
    await user.click(screen.getByLabelText('Colour name'))
    await user.keyboard('l c{Delete}{Backspace}')
    expect(s().colors).toHaveLength(5)
    expect(s().colors.some((c) => c.locked)).toBe(false)
    expect(regenerate).not.toHaveBeenCalled()
    screen.getByLabelText(`Lock ${second}`).focus()
    await user.keyboard(' ')
    expect(s().colors[1]!.locked).toBe(true)
    expect(regenerate).not.toHaveBeenCalled()
  })
})

describe('palette helpers', () => {
  const c = (hex: string, locked = false, weight = 0.25): Color => ({ hex, weight, locked, name: null })
  it('finds a colour in pasted text', () => {
    for (const [text, hex] of [['#E2582D;', '#e2582d'], ['0xe2582d', '#e2582d'], ['color: #fa0', '#ffaa00'], ['rgb(226, 88, 45)', '#e2582d'], ['E2 58 2D', '#e2582d'], ['#e2582dff', '#e2582d'], ['nothing', null], ['', null]] as const) expect(readColour(text), text).toBe(hex)
  })
  it('keeps locked colours when the palette changes length', () => {
    const now = [c('#000001'), c('#000002', true), c('#000003'), c('#000004', true)]
    const next = keepLocked(now, [c('#aaaaaa'), c('#bbbbbb'), c('#cccccc')])
    expect(next.map((x) => x.hex)).toEqual(['#aaaaaa', '#000002', '#000004'])
    expect(next.reduce((n, x) => n + x.weight, 0)).toBeCloseTo(1)
  })
  it('dresses a palette in a harmony without moving the base, locks or lightness order', () => {
    const out = applyHarmony([c('#101010'), c('#e2582d'), c('#f0f0f0'), c('#777777', true)], 1, ['#e2582d', '#eeeeff', '#202040', '#888899'])
    expect(out.map((x) => x.hex)).toEqual(['#202040', '#e2582d', '#eeeeff', '#777777'])
  })
})
