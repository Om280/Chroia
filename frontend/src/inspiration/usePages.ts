import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '@/lib/types'

interface State<T> { items: T[]; bookmark: string | null; busy: boolean; error: unknown }

/** A bookmarked list. A new `key` starts over; answers to older requests are dropped, and old items stay until new ones arrive. */
export function usePages<T extends { id: string }>(key: string, load: (bookmark: string | null) => Promise<Page<T>>) {
  const [state, set] = useState<State<T>>({ items: [], bookmark: null, busy: true, error: null })
  const run = useRef(0)
  const latest = useRef(load)
  latest.current = load

  const get = useCallback(async (from: string | null) => {
    const id = ++run.current
    set((s) => ({ ...s, busy: true, error: null }))
    try {
      const page = await latest.current(from)
      if (id !== run.current) return
      set((s) => {
        const seen = new Set(from ? s.items.map((i) => i.id) : [])
        return { items: [...(from ? s.items : []), ...page.items.filter((i) => !seen.has(i.id))], bookmark: page.bookmark, busy: false, error: null }
      })
    } catch (error) {
      if (id === run.current) set((s) => ({ ...s, busy: false, error }))
    }
  }, [])

  useEffect(() => {
    void get(null)
    return () => { run.current++ }
  }, [key, get])

  return { ...state, reload: () => get(null), more: () => { if (state.bookmark && !state.busy) void get(state.bookmark) } }
}
