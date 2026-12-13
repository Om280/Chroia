import type { SavedPalette } from '@/lib/types'

/** Two at most: choosing a third lets go of the first. */
export const pick = (chosen: string[], ref: string) => (chosen.includes(ref) ? chosen.filter((r) => r !== ref) : [...chosen, ref].slice(-2))

/** `null` is every palette, `''` the ones in no collection. */
export function visible(palettes: SavedPalette[], collection: string | null, query: string) {
  const q = query.trim().toLowerCase()
  return palettes.filter((p) =>
    (collection === null || (p.collection_id ?? '') === collection) &&
    (!q || `${p.name} ${p.note} ${p.source_title ?? ''} ${p.colors.map((c) => `${c.hex} ${c.name ?? ''}`).join(' ')}`.toLowerCase().includes(q)))
}

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso)
  const ago = Math.round((dayOf(now) - dayOf(d)) / 864e5)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}

const UNDO_MS = 7000
const leaving = new Map<string, ReturnType<typeof setTimeout>>()
export const isLeaving = (id: string) => leaving.has(id)
/** Deletes once the undo toast has gone, so undo keeps the same id and place.
 *  shortcut: closing the tab within those seconds keeps the palette, add a server-side undo if that matters */
export function deleteLater(id: string, commit: () => Promise<void>, failed: (e: unknown) => void) {
  leaving.set(id, setTimeout(() => void commit().catch(failed).finally(() => leaving.delete(id)), UNDO_MS))
  return () => {
    clearTimeout(leaving.get(id))
    leaving.delete(id)
  }
}
