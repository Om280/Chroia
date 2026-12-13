import { AnimatePresence, motion } from 'framer-motion'
import { create } from 'zustand'
import { ApiError } from '@/lib/api'

interface Toast { id: number; text: string; tone: 'note' | 'error'; action?: { label: string; run: () => void } }
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }))
let next = 1
const dismiss = (id: number) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }))

export function toast(text: string, opts: Partial<Pick<Toast, 'tone' | 'action'>> = {}) {
  const t: Toast = { id: next++, text, tone: 'note', ...opts }
  useToasts.setState((s) => ({ items: [...s.items.filter((x) => x.text !== text), t].slice(-3) }))
  setTimeout(() => dismiss(t.id), t.action || t.tone === 'error' ? 7000 : 2600)
}
export const toastError = (e: unknown) => {
  if (e instanceof DOMException && e.name === 'AbortError') return
  toast(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.', { tone: 'error' })
}

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(`Copied ${what}`)
  } catch {
    toast('The browser blocked the clipboard. Select the value and copy it by hand.', { tone: 'error' })
  }
}

export function Toasts() {
  const items = useToasts((s) => s.items)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.24 }} className="pointer-events-auto flex max-w-[min(560px,100%)] items-center gap-4 rounded-[4px] bg-ink py-2.5 pl-4 pr-2.5 font-[520] text-invert shadow-[0_8px_30px_rgb(0_0_0/.25)]">
            <span className="py-0.5 pr-1.5">{t.text}</span>
            {t.action && (
              <button className="rounded-[3px] bg-invert/15 px-2.5 py-1 hover:bg-invert/25" onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
