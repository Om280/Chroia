import { create } from 'zustand'
import type { Source } from '@/lib/types'

/** `visit` is the history entry whose ?text= was already composed. Survives a visit to the Studio, so coming back doesn't run the same words again. */
export const useMood = create<{ text: string; source: Source | null; visit: string | null }>(() => ({ text: '', source: null, visit: null }))
