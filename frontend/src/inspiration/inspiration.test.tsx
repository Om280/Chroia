import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, getSession } from '@/lib/api'
import type { Board, Pin, PinterestStatus, Session, Source } from '@/lib/types'
import Inspiration from '@/pages/Inspiration'
import { problem, usage } from './errors'
import { bothKeys } from './keys'
import { leave } from './leave'
import { masonry, ratioOf } from './masonry'
import { tile } from './Stage'
import { add, composeBody, EMPTY, extend, MAX_PINS, remove, toggle } from './selection'

vi.mock('@/gl/Composer', () => ({ Composer: () => null }))
vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/lib/api', async (original) => {
  const real = await original<typeof import('@/lib/api')>()
  return { ...real, getSession: vi.fn(), api: { ...real.api, pinterestSource: vi.fn(), source: vi.fn(), pinterest: { ...real.api.pinterest, boards: vi.fn(), pins: vi.fn(), searchPins: vi.fn(), disconnect: vi.fn(), setup: vi.fn(), forgetSetup: vi.fn() } } }
})

const pin = (id: string, over: Partial<Pin> = {}): Pin => ({ id, title: `Pin ${id}`, description: '', alt_text: '', image_url: `/${id}.jpg`, image_width: 600, image_height: 800, dominant_color: null, media_type: 'image', board_id: 'b1', url: `https://www.pinterest.com/pin/${id}/`, analysable: true, ...over })
const pins = ['1', '2', '3', '4', '5', '6'].map((i) => pin(i, i === '4' ? { analysable: false, image_url: null } : {}))
const ids = (s: { pins: Pin[] }) => s.pins.map((p) => p.id)
const board: Board = { id: 'b1', name: 'Quiet rooms', description: 'Lamplight', pin_count: 6, privacy: 'PUBLIC', cover_url: '/c.jpg', thumbnail_urls: ['/t.jpg'], url: '' }
const source: Source = {
  id: 's1', kind: 'pinterest', title: 'Quiet rooms', created_at: '2026-12-12T10:00:00Z', thumb_url: null, fidelity: 1, count: 6, brief: null, analysis: null,
  takes: [{ id: 't1', title: 'As it is', interpretation: 'true', rationale: 'The main colours.', colors: [{ hex: '#203040', weight: 0.6, locked: false }, { hex: '#e0c090', weight: 0.4, locked: false }] }],
  pinterest: { board_id: 'b1', pin_ids: ['1'], sample: true, used: 5, failed: 1, available: 6, truncated: false },
}

describe('selection', () => {
  it('toggles and moves the anchor', () => {
    const one = toggle(EMPTY, pins[1]!)
    expect(one).toMatchObject({ anchor: '2' })
    expect(ids(toggle(one, pins[1]!))).toEqual([])
  })
  it('selects a shift range in both directions, leaving out Pins that can’t be read', () => {
    expect(ids(extend(toggle(EMPTY, pins[1]!), pins, pins[4]!))).toEqual(['2', '3', '5'])
    expect(ids(extend(toggle(EMPTY, pins[4]!), pins, pins[2]!))).toEqual(['5', '3'])
  })
  it('keeps the anchor across ranges and falls back to a toggle without one', () => {
    const s = extend(extend(toggle(EMPTY, pins[0]!), pins, pins[2]!), pins, pins[5]!)
    expect(s.anchor).toBe('1')
    expect(ids(s)).toEqual(['1', '2', '3', '5', '6'])
    expect(ids(extend(EMPTY, pins, pins[2]!))).toEqual(['3'])
  })
  it('never holds more than the backend accepts', () => {
    expect(add(EMPTY, Array.from({ length: 200 }, (_, i) => pin(`x${i}`))).pins).toHaveLength(MAX_PINS)
  })
  it('removes one', () => expect(ids(remove(add(EMPTY, pins), '3'))).toEqual(['1', '2', '5', '6']))
  it('asks for a board or for Pins, never both', () => {
    const settings = { count: 7, fidelity: 0.5 }
    expect(composeBody({ board_id: 'b1' }, settings)).toEqual({ board_id: 'b1', count: 7, fidelity: 0.5 })
    expect(composeBody({ pins: pins.slice(0, 2) }, settings)).toEqual({ pin_ids: ['1', '2'], count: 7, fidelity: 0.5 })
  })
})

describe('masonry', () => {
  const ratios = Array.from({ length: 40 }, (_, i) => [0.7, 1.5, 1, 1.9, 1.25][(i * 3) % 5]!)
  it('keeps columns within one item of each other', () => {
    const { boxes, height } = masonry(ratios, 1000, 4, 10, 40)
    const ends = [0, 1, 2, 3].map((c) => Math.max(...boxes.filter((b) => Math.round(b.x / b.w) === c).map((b) => b.y + b.h)))
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThanOrEqual(Math.max(...boxes.map((b) => b.h)) + 10)
    expect(height).toBeCloseTo(Math.max(...ends))
  })
  it('fills the first row in order and never moves earlier items when more arrive', () => {
    const few = masonry(ratios.slice(0, 12), 1000, 4, 10, 40).boxes
    expect(few.slice(0, 4).map((b) => b.y)).toEqual([0, 0, 0, 0])
    expect(few[0]!.x).toBeLessThan(few[1]!.x)
    expect(masonry(ratios, 1000, 4, 10, 40).boxes.slice(0, 12)).toEqual(few)
  })
  it('has a ratio when Pinterest sends no size', () => expect(ratioOf({ image_width: null, image_height: null })).toBe(1.25))
})

it('fills the collage completely, whatever the number of pictures', () => {
  for (const n of [1, 2, 7, 13, 48]) {
    const boxes = tile(n, 1000, 400)
    expect(boxes).toHaveLength(n)
    expect(boxes.reduce((sum, b) => sum + b.w * b.h, 0)).toBeCloseTo(400000)
  }
})

describe('problems', () => {
  it('has its own words for every code', () => {
    const codes = ['not_configured', 'not_connected', 'expired', 'denied', 'rate_limited', 'restricted', 'unavailable', 'images_unavailable'].map((c) => problem(`pinterest_${c}`))
    expect(new Set(codes.map((p) => p.title)).size).toBe(8)
    expect(codes.every((p) => p.title !== problem('unknown').title)).toBe(true)
  })
  it('offers the action that helps', () => {
    expect(problem('pinterest_expired').action).toBe('connect')
    expect(problem('pinterest_rate_limited', { retry_after: 42 }).body).toContain('42 seconds')
    expect(problem('pinterest_rate_limited', { retry_after: 600 }).body).toContain('10 minutes')
    expect(problem('pinterest_rate_limited', { retry_after: null }).body).toContain('didn’t say')
    expect(problem('pinterest_restricted').body).toContain('has to approve')
  })
  it('states what was left out', () => {
    expect(usage({ ...source.pinterest!, used: 118, failed: 2, available: 340, truncated: true })).toEqual(['Composed from 118 Pins.', '2 Pins couldn’t be read and were left out.', 'The board holds 340 Pins. CHROIA reads the first 120.'])
    expect(usage({ ...source.pinterest!, used: 1, failed: 0 })).toEqual(['Composed from 1 Pin.'])
  })
})

it('sorts a paste of both keys, whatever it looks like', () => {
  const both = { id: '1234567', secret: 'fa-ke_0' }
  for (const text of ['1234567 fa-ke_0', '1234567\nfa-ke_0\n', 'id: 1234567 secret: fa-ke_0', 'App secret key: fa-ke_0\r\nApp ID: 1234567', 'App ID\n1234567\nApp secret key\nfa-ke_0', 'CHROIA_PINTEREST_CLIENT_ID=1234567\nCHROIA_PINTEREST_CLIENT_SECRET=fa-ke_0']) expect(bothKeys(text)).toEqual(both)
  for (const text of ['', ' 1234567 ', 'secret: fa-ke_0', 'one two three']) expect(bothKeys(text)).toBeNull()
})

describe('page', () => {
  const statusOf = (p: Partial<PinterestStatus>): PinterestStatus => ({ mode: 'sample', connected: false, username: null, scopes: [], reason: null, setup: null, redirect_uri: null, ...p })
  const session = (p: Partial<PinterestStatus>) => vi.mocked(getSession).mockResolvedValue({ csrf_token: 'x', llm_available: false, preferences: {}, pinterest: statusOf(p) } satisfies Session)
  const show = (path = '/inspiration') => render(<MemoryRouter initialEntries={[path]}><Inspiration /></MemoryRouter>)
  beforeEach(() => {
    window.scrollTo = vi.fn() as never
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
    vi.mocked(api.pinterest.boards).mockResolvedValue({ items: [board], bookmark: null })
    vi.mocked(api.pinterest.pins).mockResolvedValue({ items: pins, bookmark: null })
    vi.mocked(api.pinterestSource).mockResolvedValue(source)
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('labels sample boards as samples', async () => {
    session({})
    show()
    expect(await screen.findByText(/not a Pinterest account/)).toBeInTheDocument()
    expect(await screen.findByText('Quiet rooms')).toBeInTheDocument()
  })
  it('explains what is asked for before connecting, and asks Pinterest for nothing', async () => {
    session({ mode: 'live' })
    show()
    expect(await screen.findByRole('link', { name: 'Connect Pinterest' })).toHaveAttribute('href', '/api/pinterest/connect')
    expect(api.pinterest.boards).not.toHaveBeenCalled()
  })
  it('gives the reason when unavailable', async () => {
    session({ mode: 'unavailable', reason: 'Pinterest is turned off on this installation.' })
    show()
    expect(await screen.findByText(/turned off on this installation/)).toBeInTheDocument()
  })
  it('explains the error Pinterest came back with and refreshes the session', async () => {
    session({ mode: 'live' })
    show('/inspiration?pinterest=pinterest_denied')
    expect(await screen.findByText(/Access was declined/)).toBeInTheDocument()
    expect(getSession).toHaveBeenCalledWith(true)
  })
  it('composes a whole board from the list and shows what was used', async () => {
    session({})
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Use the whole board Quiet rooms' }))
    expect(api.pinterestSource).toHaveBeenCalledWith({ board_id: 'b1', count: 6, fidelity: 1 })
    expect(await screen.findByText(/Composed from 5 Pins\. 1 Pin couldn’t be read and was left out/)).toBeInTheDocument()
  })
  it('composes the Pins picked with a shift range', async () => {
    session({})
    show('/inspiration?board=b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Pin 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pin 5' }), { shiftKey: true })
    expect(screen.getByRole('button', { name: 'Pin 3' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Compose from 3 Pins' }))
    await waitFor(() => expect(api.pinterestSource).toHaveBeenCalledWith({ pin_ids: ['2', '3', '5'], count: 6, fidelity: 1 }))
  })
  it('says why a Pin can’t be used and links each Pin back', async () => {
    session({})
    show('/inspiration?board=b1')
    const blocked = await screen.findByRole('button', { name: /Pin 4\. Pinterest sent no picture/ })
    fireEvent.click(blocked)
    expect(blocked).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('link', { name: 'Pin 1' })).toHaveAttribute('href', 'https://www.pinterest.com/pin/1/')
  })
  it('offers to reconnect when the connection expires mid-way, and shows no boards', async () => {
    session({ mode: 'live', connected: true })
    vi.mocked(api.pinterest.boards).mockRejectedValue(new ApiError('pinterest_expired', 'x', 401))
    show()
    expect(await screen.findByText('Your Pinterest connection has expired')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Connect again' })).toBeInTheDocument()
  })

  describe('guided connection', () => {
    const redirect_uri = 'http://localhost:8787/api/pinterest/callback'
    const connect = () => screen.findByRole('button', { name: 'Connect Pinterest' })
    const start = async () => {
      session({ setup: 'needed', redirect_uri })
      show()
      fireEvent.click(await connect())
      const form = within(screen.getByRole('dialog', { name: 'Connect Pinterest' }))
      return { form, id: form.getByLabelText<HTMLInputElement>('App id'), secret: form.getByLabelText<HTMLInputElement>('App secret key'), send: form.getByRole('button', { name: 'Connect Pinterest' }) }
    }
    const fill = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
    let to: ReturnType<typeof vi.spyOn>
    beforeEach(() => { to = vi.spyOn(leave, 'to').mockImplementation(() => {}) })

    it('checks trimmed keys once, forgets the secret and goes to Pinterest', async () => {
      vi.mocked(api.pinterest.setup).mockResolvedValue(statusOf({ mode: 'live', setup: 'saved', redirect_uri }))
      const { form, id, secret, send } = await start()
      expect(form.getByText(redirect_uri)).toBeInTheDocument()
      fill(id, ' 1234567 ')
      fill(secret, 'fake ')
      fireEvent.submit(send.closest('form')!)
      fireEvent.submit(send.closest('form')!)
      await waitFor(() => expect(to).toHaveBeenCalledWith('/api/pinterest/connect'))
      expect(vi.mocked(api.pinterest.setup).mock.calls).toEqual([['1234567', 'fake']])
      expect(secret.value).toBe('')
      expect(send).toBeDisabled()
    })
    it('keeps the id and says what is wrong when Pinterest refuses the keys', async () => {
      vi.mocked(api.pinterest.setup).mockRejectedValue(new ApiError('pinterest_bad_app', 'x', 422))
      const { id, secret, send } = await start()
      fill(id, '1234567')
      fill(secret, 'fake')
      fireEvent.click(send)
      await waitFor(() => expect(secret).toHaveAccessibleDescription(/didn’t accept/))
      expect([id.value, secret.value]).toEqual(['1234567', ''])
      expect(id).toBeInvalid()
      expect(secret).toHaveFocus()
      expect(to).not.toHaveBeenCalled()
    })
    it('keeps only the id when Pinterest didn’t answer, and tries again with a fresh secret', async () => {
      vi.mocked(api.pinterest.setup).mockRejectedValue(new ApiError('pinterest_unavailable', 'x', 502))
      const { form, id, secret, send } = await start()
      fill(id, '1234567')
      fill(secret, 'fake')
      fireEvent.click(send)
      const again = await form.findByRole('button', { name: 'Try again' })
      expect([id.value, secret.value]).toEqual(['1234567', ''])
      fill(secret, 'fake')
      fireEvent.click(again)
      await waitFor(() => expect(api.pinterest.setup).toHaveBeenCalledTimes(2))
    })
    it('asks for what is missing by its field', async () => {
      const { id, send } = await start()
      fireEvent.click(send)
      expect(id).toHaveAccessibleDescription('Paste the app id.')
      expect(api.pinterest.setup).not.toHaveBeenCalled()
    })
    it('splits a paste of both values between the fields', async () => {
      const { id, secret } = await start()
      fireEvent.paste(secret, { clipboardData: { getData: () => 'id: 1234567\nsecret: fake' } })
      expect([id.value, secret.value]).toEqual(['1234567', 'fake'])
    })
    it('forgets the secret but not the id when closed', async () => {
      const { form, id, secret } = await start()
      fill(id, '1234567')
      fill(secret, 'fake')
      fireEvent.click(form.getByRole('button', { name: 'Close' }))
      await waitFor(() => expect(secret.value).toBe(''))
      fireEvent.click(await connect())
      expect(screen.getByLabelText('App id')).toHaveValue('1234567')
      expect(screen.getByLabelText('App secret key')).toHaveValue('')
    })
    it('doesn’t leave for Pinterest when it was closed while checking', async () => {
      let answer = (_: PinterestStatus) => {}
      vi.mocked(api.pinterest.setup).mockReturnValue(new Promise((r) => { answer = r }))
      const { form, id, secret, send } = await start()
      fill(id, '1234567')
      fill(secret, 'fake')
      fireEvent.click(send)
      fireEvent.click(form.getByRole('button', { name: 'Close' }))
      answer(statusOf({ mode: 'live', setup: 'saved', redirect_uri }))
      expect(await screen.findByRole('button', { name: 'Use a different app' })).toBeInTheDocument()
      expect(to).not.toHaveBeenCalled()
    })
    it('shows no form where keys can’t be added', async () => {
      session({})
      show()
      expect(await screen.findByText(/Whoever runs this installation/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Connect Pinterest' })).toBeNull()
    })
    it('goes back to the samples when the app is forgotten', async () => {
      session({ mode: 'live', setup: 'saved', redirect_uri })
      vi.mocked(api.pinterest.forgetSetup).mockResolvedValue(statusOf({ setup: 'needed', redirect_uri }))
      show()
      fireEvent.click(await screen.findByRole('button', { name: 'Use a different app' }))
      expect(api.pinterest.forgetSetup).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Forget this app for everyone here?' }))
      expect(await screen.findByText(/not a Pinterest account/)).toBeInTheDocument()
    })
    it('opens from an error that came back before any app was set up', async () => {
      session({ setup: 'needed', redirect_uri })
      show('/inspiration?pinterest=pinterest_not_configured')
      fireEvent.click(await connect())
      expect(screen.getByRole('dialog', { name: 'Connect Pinterest' })).toBeInTheDocument()
    })
  })
  it('celebrates only a connection that is really there, and any key skips it', async () => {
    session({})
    show('/inspiration?pinterest=connected')
    await screen.findByText('Quiet rooms')
    expect(screen.queryByText('Pinterest is connected')).toBeNull()
    cleanup()
    session({ mode: 'live', connected: true, username: 'ana' })
    show('/inspiration?pinterest=connected')
    expect(await screen.findByText('Here are your boards, ana.')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Enter' })
    await waitFor(() => expect(screen.queryByText('Pinterest is connected')).toBeNull(), { timeout: 3000 })
  })
})
