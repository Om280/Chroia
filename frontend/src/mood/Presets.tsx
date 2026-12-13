import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { readableOn } from '@/lib/color'
import { cascade, spring } from '@/lib/motion'
import type { VibePreset } from '@/lib/types'
import { useFling } from './useFling'

/** A rail of starting points to throw sideways. It leans with its own speed. */
export function Presets({ chosen, onPreview, onChoose }: { chosen: string | undefined; onPreview: (p: VibePreset | null) => void; onChoose: (p: VibePreset) => void }) {
  const [presets, setPresets] = useState<VibePreset[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [rail, go] = useFling<HTMLDivElement>()
  const reduced = useReducedMotion()
  const { scrollX } = useScroll({ container: rail })
  const lean = useSpring(useTransform(useVelocity(scrollX), [-2600, 2600], reduced ? [0, 0] : [11, -11]), { stiffness: 190, damping: 15, mass: 0.7 })
  const load = () => {
    setFailed(false)
    api.presets().then(setPresets, () => setFailed(true))
  }
  useEffect(load, [])

  const names = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const held = useRef(false) // a jump names its own group until a hand moves the rail
  const release = () => { held.current = false }
  useMotionValueEvent(scrollX, 'change', (x) => {
    const el = rail.current
    if (!el || held.current) return
    // The reading point slides from the left edge to the right one, so the last groups get their turn too.
    const point = x + (el.clientWidth * x) / Math.max(1, el.scrollWidth - el.clientWidth) + 40
    setAt(Math.max(0, [...el.children].findLastIndex((g) => (g as HTMLElement).offsetLeft <= point)))
  })
  const jump = (i: number, byKey: boolean) => {
    const el = rail.current!
    const group = el.children[i] as HTMLElement
    held.current = true
    setAt(i)
    go(group.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft))
    if (byKey) group.querySelector('button')?.focus({ preventScroll: true })
  }
  useEffect(() => {
    const row = names.current
    const name = row?.children[at] as HTMLElement | undefined
    if (row && name) row.scrollLeft = name.offsetLeft - (row.clientWidth - name.offsetWidth) / 2
  }, [at, presets])

  const groups = [...new Set(presets?.map((p) => p.group))].map((g) => [g, presets!.filter((p) => p.group === g)] as const)
  let n = 0
  return (
    <section aria-label="Starting points" className="min-h-[158px]">
      {failed && <p className="flex flex-wrap items-center gap-4 px-[var(--gutter)] py-6">The starting points didn’t load. You can still write your own. <button type="button" className="btn" onClick={load}>Load them again</button></p>}
      <div ref={names} role="group" aria-label="Jump to a group" className="relative flex gap-x-5 overflow-x-auto scroll-smooth px-[var(--gutter)] [scrollbar-width:none] motion-reduce:scroll-auto">
        {groups.map(([group], i) => (
          <button key={group} type="button" aria-current={i === at} onClick={(e) => jump(i, e.detail === 0)} className="relative h-9 shrink-0 font-[550] pointer-coarse:h-11 pointer-coarse:min-w-11">
            {group}
            {i === at && <motion.span layoutId="preset-group" transition={reduced ? { duration: 0 } : spring.snap} className="absolute inset-x-0 bottom-1 h-0.5 bg-ink" />}
          </button>
        ))}
      </div>
      <div ref={rail} onPointerDown={release} onWheel={release} onKeyDown={release} className="flex cursor-grab select-none gap-7 overflow-x-auto overflow-y-hidden px-[var(--gutter)] pb-5 pt-3 [scrollbar-width:none] active:cursor-grabbing">
        {groups.map(([group, items]) => (
          <div key={group} role="group" aria-label={group} className="shrink-0">
            <div className="flex gap-1">
              {items.map((p) => {
                const on = chosen === p.id
                return (
                  <motion.div key={p.id} style={{ skewX: lean }} initial={{ y: 150 }} animate={{ y: 0 }} transition={{ ...spring.heavy, delay: cascade(Math.min(n++, 11), 12, 0.35) }}>
                    <motion.button type="button" aria-label={p.label} title={p.text} aria-pressed={on} onClick={() => onChoose(p)} whileHover={{ y: -9 }} whileFocus={{ y: -9 }} whileTap={{ y: 0, scale: 0.96 }} transition={spring.snap}
                      onPointerEnter={(e) => e.pointerType === 'mouse' && onPreview(p)} onPointerLeave={() => onPreview(null)} onFocus={(e) => e.currentTarget.matches(':focus-visible') && onPreview(p)} onBlur={() => onPreview(null)}
                      className={`flex h-[104px] w-[154px] flex-col text-left ${on ? 'outline-[3px] outline-offset-2 outline-ink' : ''}`}>
                      <span className="flex min-h-0 flex-[2.4] items-end px-2.5 pb-1.5 font-[560] leading-[1.15]" style={{ background: p.preview[0], color: readableOn(p.preview[0]!) }}>{p.label}</span>
                      <span className="flex min-h-0 flex-1">{p.preview.slice(1).map((hex, i) => <span key={i} className="h-full" style={{ background: hex, flexGrow: p.preview.length - i }} />)}</span>
                    </motion.button>
                  </motion.div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
