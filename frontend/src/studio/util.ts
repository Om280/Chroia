import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { hexToOklab, oklabDistance, parseHex, rgbToHex } from '@/lib/color'
import type { Cluster, Color } from '@/lib/types'
import { MIN_COLORS, useStudio, type StudioColor } from '@/state/studio'
import { toast, toastError } from '@/ui/toast'
import { sendWave } from './wave'

/** The colour under the pointer, shared by the columns and the picture. */
export const useHover = create<{ id: string | null }>(() => ({ id: null }))

/** There is always a colour to inspect: the first one when nothing was picked. */
export const useSelected = (): StudioColor => useStudio((s) => s.colors.find((c) => c.id === s.selectedId) ?? s.colors[0]!)
export const selected = () => {
  const s = useStudio.getState()
  return s.colors.find((c) => c.id === s.selectedId) ?? s.colors[0]!
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia?.(query)
      m?.addEventListener('change', cb)
      return () => m?.removeEventListener('change', cb)
    },
    () => window.matchMedia?.(query).matches ?? true,
  )
}

/** Turns off colour easing until the pointer is released (see .tint in styles.css). */
export function holdLive() {
  const root = document.documentElement
  if ('live' in root.dataset) return
  root.dataset.live = ''
  const ends = ['pointerup', 'pointercancel', 'keyup', 'blur'] as const
  const off = () => {
    delete root.dataset.live
    for (const e of ends) window.removeEventListener(e, off)
  }
  for (const e of ends) window.addEventListener(e, off)
}
/** Arrow keys on a slider are a live change too: a step that small must not pour a coat of paint. */
export const holdLiveKeys = (e: { key: string; target: EventTarget }) => {
  if (/^(Arrow|Page|Home|End)/.test(e.key) && (e.target as Element).matches('[type=range], [role=slider]')) holdLive()
}

export function regenerate() {
  const s = useStudio.getState()
  if (s.colors.every((c) => c.locked)) return toast('Every colour is locked. Unlock one to regenerate.')
  if (s.busy) return
  s.regenerate().catch(toastError)
  // The wave leaves when the colours change, not when they were asked for.
  const stop = useStudio.subscribe((now, was) => {
    if (now.colors !== was.colors || !now.busy) stop()
    if (now.colors !== was.colors && now.seed !== was.seed) sendWave(false)
  })
}

/** Removes a colour and moves the selection to its neighbour. */
export function removeColour(id: string) {
  const s = useStudio.getState()
  if (s.colors.length <= MIN_COLORS) return toast('A palette needs at least two colours.')
  const i = s.colors.findIndex((c) => c.id === id)
  s.remove(id)
  s.select((s.colors[i + 1] ?? s.colors[i - 1])!.id)
}

export const plain = (colors: Color[]): Color[] => colors.map(({ hex, name, weight, locked }) => ({ hex, name, weight, locked }))

/** Where each locked colour sits in a palette of `count`: its own place, or the last free one if the palette got shorter. */
export function placeLocks(colors: Color[], count: number): Map<number, Color> {
  const at = new Map<number, Color>()
  colors.forEach((c, i) => { if (c.locked && i < count) at.set(i, c) })
  colors.forEach((c, i) => {
    if (!c.locked || i < count) return
    let slot = count - 1
    while (slot >= 0 && at.has(slot)) slot--
    if (slot >= 0) at.set(slot, c)
  })
  return at
}
/** `next` with the locked colours of `current` left in place. */
export function keepLocked(current: Color[], next: Color[]): Color[] {
  const locks = placeLocks(current, next.length)
  const merged = next.map((c, i) => locks.get(i) ?? { ...c, locked: false })
  const sum = merged.reduce((n, c) => n + c.weight, 0) || 1
  return merged.map((c) => ({ ...c, weight: c.weight / sum }))
}
/** Dresses the palette in a harmony: locked and base colours stay, the rest keep their lightness order and proportions. */
export function applyHarmony(current: Color[], baseIndex: number, harmony: string[]): Color[] {
  const L = (hex: string) => hexToOklab(hex)[0]
  const rest = [...harmony]
  const at = rest.indexOf(current[baseIndex]!.hex)
  if (at >= 0) rest.splice(at, 1)
  const open = current.flatMap((c, i) => (c.locked || i === baseIndex ? [] : [i])).sort((a, b) => L(current[a]!.hex) - L(current[b]!.hex))
  const picks = rest.slice(0, open.length).sort((a, b) => L(a) - L(b))
  const out = current.map((c) => ({ ...c }))
  open.slice(0, picks.length).forEach((i, k) => { out[i] = { ...out[i]!, hex: picks[k]!, name: null } })
  return out
}
/** Load colours over the current palette without losing the selection. They pour in from `from`, the thing that was pressed. */
export function apply(colors: Color[], opts: { takeId?: string | null; gesture?: string } = {}, from?: Element | null) {
  sendWave(true, from)
  const s = useStudio.getState()
  const keep = s.selectedId
  s.load(plain(colors), { takeId: null, ...opts })
  if (keep && useStudio.getState().colors.some((c) => c.id === keep)) s.select(keep)
}

export function nearestCluster(hex: string, clusters: Cluster[]) {
  let best: { cluster: Cluster; distance: number } | null = null
  for (const cluster of clusters) {
    const distance = oklabDistance(hex, cluster.hex)
    if (!best || distance < best.distance) best = { cluster, distance }
  }
  return best
}

/** Finds a colour in whatever was pasted: `#E2582D;`, `0xe2582d`, `color: #fa0`, `rgb(226, 88, 45)`, `E2 58 2D`. */
export function readColour(text: string): string | null {
  const rgb = text.match(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i)
  if (rgb) return rgbToHex(rgb.slice(1).map(Number))
  const tight = parseHex(text.replace(/[\s#"'`;,]/g, ''))
  if (tight) return tight
  const m = text.match(/(?:^|[^0-9a-z])(?:0x)?([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z])/i)?.[1]
  return m ? parseHex(m.length === 8 ? m.slice(0, 6) : m.length === 4 ? m.slice(0, 3) : m) : null
}

/** Debounced request keyed by `key`. Keeps the last answer on screen while the next one loads. A null key waits. */
export function useRemote<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>, delay = 250) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true })
  const [attempt, setAttempt] = useState(0)
  const run = useRef(fetcher)
  run.current = fetcher
  useEffect(() => {
    if (key === null) return
    const ctl = new AbortController()
    setState((s) => ({ ...s, loading: true }))
    const t = setTimeout(() => {
      run.current(ctl.signal).then(
        (data) => { if (!ctl.signal.aborted) setState({ data, error: null, loading: false }) },
        (e: Error) => { if (!ctl.signal.aborted) setState((s) => ({ ...s, error: e.message, loading: false })) },
      )
    }, delay)
    return () => { clearTimeout(t); ctl.abort() }
  }, [key, attempt, delay])
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}
