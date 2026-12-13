import { api } from '@/lib/api'
import { hexToOklab } from '@/lib/color'
import type { Color, Comparison, Side } from '@/lib/types'
import { useStudio } from '@/state/studio'

export type Ref = { kind: 'current' } | { kind: 'source' | 'palette'; id: string }

/** `current`, `source:ID` or `palette:ID`. Anything else is not a side. */
export function parseSide(value: string | null): Ref | null {
  if (value === 'current') return { kind: 'current' }
  const m = /^(source|palette):([A-Za-z0-9_-]{1,64})$/.exec(value ?? '')
  return m ? { kind: m[1] as 'source' | 'palette', id: m[2]! } : null
}
export const compareHref = (a: string, b: string) => `/dna?${new URLSearchParams({ a, b })}`

export interface Resolved { title: string; colors: Color[]; side: Side; thumb: string | null }

export async function resolveSide(ref: Ref): Promise<Resolved> {
  if (ref.kind === 'current') {
    const s = useStudio.getState()
    const colors = s.colors.map(({ id: _, ...c }) => c)
    return { title: s.title, colors, side: { colors }, thumb: s.source?.thumb_url ?? null }
  }
  if (ref.kind === 'source') {
    const s = await api.source(ref.id)
    return { title: s.title, colors: s.takes[0]?.colors ?? [], side: { source_id: s.id }, thumb: s.thumb_url }
  }
  const p = (await api.palettes()).find((x) => x.id === ref.id)
  if (!p) throw new Error('missing')
  return { title: p.name, colors: p.colors, side: { colors: p.colors }, thumb: p.source_thumb_url }
}

/** A stretch of the helix, 0 to 1 along its axis. */
export interface Span { from: number; to: number }
const shares = (colors: Color[]) => {
  const w = colors.map((c) => Math.max(c.weight, 0.07))
  const sum = w.reduce((n, x) => n + x, 0)
  return w.map((x) => x / sum)
}
const byLight = (colors: Color[]) => (x: number, y: number) => hexToOklab(colors[y]!.hex)[0] - hexToOklab(colors[x]!.hex)[0]

/** One palette on its own, light to dark over the whole axis. */
export function alone(colors: Color[]): Span[] {
  const share = shares(colors)
  const spans: Span[] = []
  let at = 0
  for (const i of colors.map((_, k) => k).sort(byLight(colors))) spans[i] = { from: at, to: (at += share[i]!) }
  return spans
}
/** Two palettes on one axis: what only A has, then the shared pairs side by side, then what only B has. */
export function braid(a: Color[], b: Color[], { shared }: Pick<Comparison, 'shared'>): { a: Span[]; b: Span[]; core: [number, number] } {
  const [wa, wb] = [shares(a), shares(b)]
  const free = (colors: Color[], side: 'a' | 'b') => colors.map((_, i) => i).filter((i) => !shared.some((s) => s[side] === i)).sort(byLight(colors))
  const pairs = [...shared].sort((x, y) => byLight(a)(x.a, y.a))
  const out = { a: [] as Span[], b: [] as Span[] }
  let at = 0
  for (const i of free(a, 'a')) out.a[i] = { from: at, to: (at += wa[i]!) }
  const start = at
  // However little is shared, it gets enough room to wind.
  const together = pairs.reduce((n, p) => n + (wa[p.a]! + wb[p.b]!) / 2, 0)
  const room = Math.max(1, 0.7 / (together || 1))
  for (const p of pairs) out.a[p.a] = out.b[p.b] = { from: at, to: (at += ((wa[p.a]! + wb[p.b]!) / 2) * room) }
  if (!pairs.length) at += 0.2
  const end = at
  for (const i of free(b, 'b')) out.b[i] = { from: at, to: (at += wb[i]!) }
  const fit = (s: Span) => ({ from: s.from / at, to: s.to / at })
  return { a: out.a.map(fit), b: out.b.map(fit), core: [start / at, end / at] }
}