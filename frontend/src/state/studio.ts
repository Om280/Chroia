import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api } from '@/lib/api'
import { hexToOklch, oklchToHex } from '@/lib/color'
import type { Color, Source, Take } from '@/lib/types'

/** `auto`: the name came from the engine, not from you, so it goes when the colour changes. */
export interface StudioColor extends Color { id: string; auto?: boolean }
/** Undo restores where the palette came from as well, so Save never writes one palette's colours over another. `doc` ties the steps of one palette together. */
interface Snapshot { colors: StudioColor[]; title: string; source: Source | null; takeId: string | null; savedId: string | null; doc: string }
const snap = ({ colors, title, source, takeId, savedId, doc }: Snapshot): Snapshot => ({ colors, title, source, takeId, savedId, doc })

const uid = () => Math.random().toString(36).slice(2, 10)
const withIds = (colors: Color[]): StudioColor[] => colors.map((c) => ({ hex: c.hex.toLowerCase(), name: c.name ?? null, weight: c.weight, locked: c.locked, id: uid() }))
/** Keep ids by position so swatches morph between colours rather than remounting. */
const reuseIds = (prev: StudioColor[], next: Color[], yours = false): StudioColor[] =>
  withIds(next).map((c, i) => {
    const old = prev[i]
    const kept = old?.name === c.name && !old?.auto
    return { ...c, id: old?.id ?? c.id, auto: !!c.name && !yours && !kept }
  })

export const MIN_COLORS = 2
export const MAX_COLORS = 12

interface StudioState extends Snapshot {
  selectedId: string | null
  seed: number
  past: Snapshot[]
  future: Snapshot[]
  busy: boolean

  /** Open a source and show one of its takes. */
  openSource: (source: Source, takeId?: string) => void
  /** Replace the palette with a take, saved palette or harmony. `link` null detaches it from its source. */
  load: (colors: Color[], opts?: { title?: string; takeId?: string | null; savedId?: string | null; source?: Source | null; gesture?: string }) => void
  setTakes: (takes: Take[], meta: { fidelity: number; count: number }) => void
  select: (id: string | null) => void
  /** Pass the same `gesture` for every step of one drag: it becomes a single undo step. */
  update: (id: string, patch: Partial<Pick<StudioColor, 'hex' | 'name' | 'weight' | 'locked'>>, gesture?: string) => void
  add: (afterIndex: number) => void
  remove: (id: string) => void
  reorder: (colors: StudioColor[]) => void
  rename: (title: string) => void
  markSaved: (id: string | null) => void
  regenerate: () => Promise<void>
  undo: () => void
  redo: () => void
}

let gestureKey: string | null = null

export const useStudio = create<StudioState>()(
  persist(
    (set, get) => {
      const commit = (next: Partial<StudioState>, gesture: string | null = null) =>
        set((s) => {
          const coalesce = gesture !== null && gesture === gestureKey
          gestureKey = gesture
          return { ...next, past: coalesce ? s.past : [...s.past, snap(s)].slice(-80), future: [] }
        })
      return {
        colors: withIds(
          ['#0e2440', '#2f6d80', '#e2582d', '#e9b44c', '#f1ead9'].map((hex, i) => ({ hex, weight: [0.32, 0.22, 0.12, 0.12, 0.22][i]!, locked: false })),
        ),
        title: 'Untitled palette',
        doc: uid(), selectedId: null, source: null, takeId: null, savedId: null, seed: 0, past: [], future: [], busy: false,

        openSource: (source, takeId) => {
          const take = source.takes.find((t) => t.id === takeId) ?? source.takes[0]
          if (take) get().load(take.colors, { title: source.title, takeId: take.id, source, savedId: null })
        },
        load: (colors, opts = {}) =>
          commit({
            colors: reuseIds(get().colors, colors, !!opts.savedId), selectedId: null, seed: 0,
            ...(opts.title !== undefined && { title: opts.title }),
            ...(opts.takeId !== undefined && { takeId: opts.takeId }),
            ...(opts.savedId !== undefined && { savedId: opts.savedId }),
            ...(opts.source !== undefined && { source: opts.source }),
            ...((opts.source !== undefined || opts.savedId !== undefined) && { doc: uid() }),
          }, opts.gesture ?? null),
        setTakes: (takes, meta) => set((s) => (s.source ? { source: { ...s.source, ...meta, takes } } : {})),
        select: (selectedId) => set({ selectedId }),
        update: (id, patch, gesture) =>
          commit(
            { colors: get().colors.map((c) => (c.id === id ? { ...c, ...(patch.hex && c.auto && { name: null, auto: false }), ...patch, ...(patch.name !== undefined && { auto: false }) } : c)), ...(patch.hex && { takeId: null }) },
            gesture ?? null,
          ),
        add: (afterIndex) => {
          const { colors } = get()
          if (colors.length >= MAX_COLORS) return
          const a = hexToOklch((colors[afterIndex] ?? colors[0]!).hex)
          const b = colors[afterIndex + 1] ? hexToOklch(colors[afterIndex + 1]!.hex) : ([a[0] > 0.5 ? a[0] - 0.22 : a[0] + 0.22, a[1] * 0.8, a[2] + 18] as const)
          const turn = ((b[2] - a[2] + 540) % 360) - 180
          const fresh: StudioColor = { id: uid(), hex: oklchToHex((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + turn / 2 + 360) % 360), name: null, weight: 1 / (colors.length + 1), locked: false }
          const scale = 1 - fresh.weight
          commit({ colors: [...colors.slice(0, afterIndex + 1), fresh, ...colors.slice(afterIndex + 1)].map((c) => (c === fresh ? c : { ...c, weight: c.weight * scale })), selectedId: fresh.id, takeId: null })
        },
        remove: (id) => {
          const { colors, selectedId } = get()
          if (colors.length <= MIN_COLORS) return
          const rest = colors.filter((c) => c.id !== id)
          const sum = rest.reduce((n, c) => n + c.weight, 0) || 1
          commit({ colors: rest.map((c) => ({ ...c, weight: c.weight / sum })), selectedId: selectedId === id ? null : selectedId, takeId: null })
        },
        reorder: (colors) => commit({ colors }, 'reorder'),
        rename: (title) => commit({ title }, 'rename'),
        markSaved: (savedId) =>
          set((s) => {
            const mark = (x: Snapshot) => (x.doc === s.doc ? { ...x, savedId } : x)
            return { savedId, past: s.past.map(mark), future: s.future.map(mark) }
          }),
        regenerate: async () => {
          const { colors, source, seed, busy } = get()
          if (busy || colors.every((c) => c.locked)) return
          set({ busy: true })
          try {
            const body = { colors: colors.map(({ id: _, ...c }) => c), seed: seed + 1 }
            // A source can be deleted while its palette is still open: carry on without it.
            const res = await (source
              ? api.regenerate({ ...body, source_id: source.id }).catch((e: { status?: number }) => { if (e.status === 404) return api.regenerate(body); throw e })
              : api.regenerate(body))
            // Ignore the answer if the palette was edited while waiting.
            if (get().colors === colors) commit({ colors: reuseIds(colors, res.colors).map((c, i) => (colors[i]?.locked ? colors[i]! : { ...c, locked: false })), seed: seed + 1, takeId: null })
          } finally {
            set({ busy: false })
          }
        },
        undo: () => {
          gestureKey = null
          set((s) => {
            const last = s.past.at(-1)
            return last ? { ...last, past: s.past.slice(0, -1), future: [snap(s), ...s.future] } : {}
          })
        },
        redo: () => {
          gestureKey = null
          set((s) => {
            const next = s.future[0]
            return next ? { ...next, future: s.future.slice(1), past: [...s.past, snap(s)] } : {}
          })
        },
      }
    },
    {
      name: 'chroia.studio',
      version: 1,
      partialize: ({ seed, ...s }) => ({ ...snap(s), seed }),
    },
  ),
)
/** Ends the current drag so the next edit starts a new undo step. */
export const endGesture = () => { gestureKey = null }
/** For blur: pressing one slider blurs the last one after the new drag has begun, and must not split it. `live` is set while the pointer is down. */
export const endGestureOnBlur = () => { if (!('live' in document.documentElement.dataset)) endGesture() }
