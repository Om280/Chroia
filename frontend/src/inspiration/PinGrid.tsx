import { animate, motion, useMotionValue, useReducedMotion, type Variants } from 'framer-motion'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cascade, spring } from '@/lib/motion'
import type { Pin } from '@/lib/types'
import { Icon } from '@/ui/Icon'
import { columnsFor, masonry, ratioOf } from './masonry'
import { blockedReason } from './selection'

const FOOTER = 44
export const pinName = (p: Pin) => p.title?.trim() || p.alt_text?.trim() || p.description?.trim().slice(0, 80) || 'Untitled Pin'

function useWidth() {
  const ref = useRef<HTMLUListElement>(null)
  const [width, setWidth] = useState(1000)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !('ResizeObserver' in window)) return
    setWidth(el.clientWidth || 1000)
    const ro = new ResizeObserver(() => { if (el.clientWidth) setWidth(el.clientWidth) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export interface Arrival { src: string; rect: DOMRect }
const FIRST = 30
const HIDDEN = 'inset(100% 0% 0% 0%)'
const SHOWN = 'inset(0% 0% 0% 0%)'
const enter: Variants = {
  away: ({ i }: { i: number }) => ({ y: 150 + (i % 5) * 34, scale: 0.8, clipPath: HIDDEN }),
  home: ({ i }: { i: number }) => ({ y: 0, scale: 1, clipPath: SHOWN, transition: { ...spring.heavy, delay: i ? cascade(i, FIRST, 0.45) : 0, clipPath: { ...spring.heavy, damping: 30, delay: i ? cascade(i, FIRST, 0.45) : 0 } } }),
}

export function PinGrid({ pins, chosen, arrival, onToggle, onAll, onLook }: { arrival?: Arrival | null; pins: Pin[]; chosen: Set<string>; onToggle: (p: Pin, range: boolean) => void; onAll: () => void; onLook: (p: Pin) => void }) {
  const [ref, width] = useWidth()
  const gap = width < 560 ? 8 : 12
  const { boxes, height } = useMemo(() => masonry(pins.map(ratioOf), width, columnsFor(width), gap, FOOTER), [pins, width, gap])

  const reduced = useReducedMotion()
  // Only the first batch makes an entrance; what loads further down is simply there.
  const batch = useRef(0)
  if (!batch.current) batch.current = pins.length
  const lead = arrival && !reduced ? pins.findIndex((p) => p.image_url === arrival.src) : -1
  const flight = { x: useMotionValue(0), y: useMotionValue(0), scale: useMotionValue(1) }
  // The cover that was clicked travels to its place among the Pins, once the columns have their real width.
  const landed = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (landed.current || !el || !arrival || lead < 0 || el.clientWidth !== width) return
    landed.current = true
    const tile = el.children[lead]!.firstElementChild!
    const to = tile.getBoundingClientRect()
    const { rect } = arrival
    flight.x.set(rect.left + rect.width / 2 - (to.left + to.width / 2))
    flight.y.set(rect.top + rect.height / 2 - (to.top + to.height / 2))
    flight.scale.set(Math.max(rect.width / to.width, rect.height / to.height))
    animate(flight.x, 0, spring.heavy)
    animate(flight.y, 0, spring.heavy)
    animate(flight.scale, 1, spring.heavy)
  }, [width]) // eslint-disable-line react-hooks/exhaustive-deps

  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); return onAll() }
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-pin]')]
    const here = all.findIndex((x) => x.closest('li')!.contains(e.target as Node))
    if (here < 0) return
    e.preventDefault()
    all[here + step]?.focus()
  }

  return (
    <ul ref={ref} className="relative" style={{ height }} onKeyDown={keys}>
      {pins.map((p, i) => {
        const box = boxes[i]!
        const on = chosen.has(p.id)
        const blocked = blockedReason(p)
        return (
          <li key={p.id} className="absolute left-0 top-0" style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }}>
            <motion.div className="origin-center" style={{ height: box.h - FOOTER, position: 'relative', ...(i === lead && { ...flight, zIndex: 2 }) }} custom={{ i }} {...(i !== lead && { variants: enter, initial: reduced || i >= Math.min(FIRST, batch.current) ? false : 'away', animate: 'home' })}>
            <motion.button data-pin={p.id} aria-pressed={on} whileTap={blocked ? {} : { scale: 0.95 }} transition={spring.snap} aria-disabled={!!blocked} aria-label={blocked ? `${pinName(p)}. ${blocked}` : pinName(p)} onClick={(e) => !blocked && onToggle(p, e.shiftKey)}
              className={`relative block size-full select-none overflow-hidden ${blocked ? '!cursor-not-allowed' : ''}`}>
              {p.image_url ? (
                <motion.img src={p.image_url} alt="" loading="lazy" decoding="async" draggable={false} initial={false} animate={{ scale: on ? 0.9 : 1 }} transition={{ type: 'spring', stiffness: 520, damping: 17, mass: 0.9 }} className={`size-full object-cover ${blocked ? 'grayscale' : ''}`} style={{ background: p.dominant_color ?? 'var(--sunken)' }} />
              ) : <span className="block size-full" style={{ background: p.dominant_color ?? 'var(--sunken)' }} />}
              {on && (
                <>
                  <span className="absolute inset-0 border-[3px] border-ink" />
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 640, damping: 18, mass: 0.7 }} className="absolute right-0 top-0 flex size-9 origin-top-right items-center justify-center bg-ink text-invert"><Icon name="check" size={18} /></motion.span>
                </>
              )}
              {blocked && <span className="absolute inset-x-0 bottom-0 bg-bg px-2.5 py-2 text-left text-[13px] leading-snug text-ink">{blocked}</span>}
            </motion.button>
            </motion.div>
            <div className="flex h-11 items-center gap-1">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer" className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink" title={`Open ${pinName(p)} at its source`}><span className="truncate">{pinName(p)}</span><Icon name="external" size={13} /></a>
              ) : <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{pinName(p)}</span>}
              {p.image_url && <button className="btn btn-quiet btn-icon -mr-2 shrink-0" aria-label={`Look closer at ${pinName(p)}`} title="Look closer" onClick={() => onLook(p)}><Icon name="eye" /></button>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
