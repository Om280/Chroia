import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import type { Color, Source } from '@/lib/types'
import { endGesture, MAX_COLORS, MIN_COLORS, useStudio } from './studio'

vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: { regenerate: vi.fn() } }))
const regenerate = vi.mocked(api.regenerate)
const s = () => useStudio.getState()
const sum = () => s().colors.reduce((n, c) => n + c.weight, 0)

beforeEach(() => {
  localStorage.clear()
  endGesture()
  useStudio.setState(useStudio.getInitialState(), true)
  regenerate.mockReset()
  regenerate.mockImplementation(async ({ colors }) => ({ colors: colors.map((c) => ({ ...c, hex: '#123456' })) }))
})

describe('studio store', () => {
  it('folds one gesture into one undo step and starts a new one afterwards', () => {
    const { id, hex } = s().colors[0]!
    s().update(id, { hex: '#111111' }, 'g')
    s().update(id, { hex: '#222222' }, 'g')
    endGesture()
    s().update(id, { hex: '#333333' }, 'g')
    expect(s().past).toHaveLength(2)
    s().undo()
    expect(s().colors[0]!.hex).toBe('#222222')
    s().undo()
    expect(s().colors[0]!.hex).toBe(hex)
    s().redo()
    expect(s().colors[0]!.hex).toBe('#222222')
  })
  it('keeps locked colours on regenerate, whatever the server says', async () => {
    const locked = s().colors[1]!
    s().update(locked.id, { locked: true })
    await s().regenerate()
    expect(s().colors[1]).toEqual({ ...locked, locked: true })
    expect(s().colors[0]!.hex).toBe('#123456')
    expect(s().colors.map((c) => c.id)).toContain(locked.id)
  })
  it('drops an answer that arrives after an edit', async () => {
    const wait = s().regenerate()
    s().update(s().colors[0]!.id, { hex: '#abcdef' })
    await wait
    expect(s().colors[0]!.hex).toBe('#abcdef')
    expect(s().busy).toBe(false)
  })
  it('regenerates without the source once the source is gone', async () => {
    useStudio.setState({ source: { id: 'gone', takes: [] } as unknown as Source })
    regenerate.mockRejectedValueOnce(Object.assign(new Error('gone'), { status: 404 }))
    await s().regenerate()
    expect(regenerate.mock.calls[1]![0]).not.toHaveProperty('source_id')
    expect(s().colors[0]!.hex).toBe('#123456')
  })
  it('keeps weights summing to one through add and remove, within the limits', () => {
    while (s().colors.length < MAX_COLORS) s().add(0)
    s().add(0)
    expect(s().colors).toHaveLength(MAX_COLORS)
    expect(sum()).toBeCloseTo(1, 6)
    while (s().colors.length > MIN_COLORS) s().remove(s().colors[0]!.id)
    s().remove(s().colors[0]!.id)
    expect(s().colors).toHaveLength(MIN_COLORS)
    expect(sum()).toBeCloseTo(1, 6)
  })
  it('undo goes back to the saved palette it came from, so Save cannot overwrite another one', () => {
    const other: Color[] = [{ hex: '#ff0000', weight: 0.5, locked: false }, { hex: '#00ff00', weight: 0.5, locked: false }]
    s().load(other, { savedId: 'a', title: 'A' })
    s().load(other, { savedId: 'b', title: 'B' })
    s().undo()
    expect([s().savedId, s().title]).toEqual(['a', 'A'])
  })
  it('drops an engine name when the colour changes, and keeps one you typed', () => {
    s().load([{ hex: '#1e282e', name: 'Coal', weight: 0.5, locked: false }, { hex: '#927835', name: 'Hazel', weight: 0.5, locked: false }], { takeId: 't', savedId: null })
    const [a, b] = s().colors
    s().update(b!.id, { name: 'Wheat' })
    s().update(a!.id, { hex: '#ff0000' })
    s().update(b!.id, { hex: '#00ff00' })
    expect(s().colors.map((c) => c.name)).toEqual([null, 'Wheat'])
  })
  it('remembers a save across undo', () => {
    s().update(s().colors[0]!.id, { hex: '#111111' })
    s().markSaved('mine')
    s().undo()
    expect(s().savedId).toBe('mine')
  })
})
