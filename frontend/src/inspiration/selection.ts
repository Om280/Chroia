import type { Pin } from '@/lib/types'

/** The backend reads at most this many Pins in one go. */
export const MAX_PINS = 120

/** `anchor` is where a shift-click range starts. Held in memory only: Pinterest content may not be stored. */
export interface Selection { pins: Pin[]; anchor: string | null }
export const EMPTY: Selection = { pins: [], anchor: null }

const has = (s: Selection, id: string) => s.pins.some((p) => p.id === id)

export function add(s: Selection, pins: Pin[], anchor = s.anchor): Selection {
  const seen = new Set(s.pins.map((p) => p.id))
  const fresh = pins.filter((p) => p.analysable && !seen.has(p.id))
  return { pins: [...s.pins, ...fresh].slice(0, MAX_PINS), anchor }
}
export const remove = (s: Selection, id: string): Selection => ({ ...s, pins: s.pins.filter((p) => p.id !== id) })

export const toggle = (s: Selection, pin: Pin): Selection =>
  has(s, pin.id) ? { ...remove(s, pin.id), anchor: pin.id } : add(s, [pin], pin.id)

/** Shift-click: everything between the anchor and this Pin, in the order shown. */
export function extend(s: Selection, shown: Pin[], pin: Pin): Selection {
  const from = shown.findIndex((p) => p.id === s.anchor)
  const to = shown.findIndex((p) => p.id === pin.id)
  if (from < 0 || to < 0) return toggle(s, pin)
  return add(s, shown.slice(Math.min(from, to), Math.max(from, to) + 1))
}

export type Target = { board_id: string } | { pins: Pin[] }
export const composeBody = (target: Target, settings: { count: number; fidelity: number }) =>
  'pins' in target ? { pin_ids: target.pins.map((p) => p.id), ...settings } : { board_id: target.board_id, ...settings }

/** Why a Pin can't be used. The API only says that it can't. */
export const blockedReason = (p: Pin) =>
  p.analysable ? null : p.image_url ? `Can’t read this ${p.media_type.replace(/_/g, ' ')} Pin` : p.media_type === 'video' ? 'Video without a cover picture' : 'Pinterest sent no picture for this Pin'
