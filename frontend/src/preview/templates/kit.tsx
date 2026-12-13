import { motion, useReducedMotion, type HTMLMotionProps, type SVGMotionProps } from 'framer-motion'
import { Component, createRef, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { contrast, hexToOklab, oklabDistance } from '@/lib/color'
import { cascade, curve, spring } from '@/lib/motion'
import { legible, type Roles } from '../roles'
import { isSweep, keepOld, sweep } from '../wave'
import '../preview.css'

type Token =
  | 'bg' | 'surface' | 'text' | 'muted' | 'primary' | 'on-primary' | 'accent' | 'on-accent' | 'border'
  /** Primary and accent, adjusted to read as text on the background and surface. */
  | 'primary-ink' | 'accent-ink'
  /** For scenery: the coolest and warmest colours of the palette, one for land, and one that stands out on the water. */
  | 'water' | 'sun' | 'land' | 'hull'
  /** Chart series, then the palette itself from dark (a1) to light (a6). */
  | `s${1 | 2 | 3 | 4 | 5 | 6}` | `a${1 | 2 | 3 | 4 | 5 | 6}`

export const v = (t: Token) => `var(--p-${t})`
/** `pct` per cent of the first colour over the second. */
export const mx = (a: Token, pct: number, b: Token) => `color-mix(in oklab, ${v(a)} ${pct}%, ${v(b)})`

function scenery(r: Roles) {
  const warmth = (hex: string) => { const [, a, b] = hexToOklab(hex); return a * 0.57 + b * 0.82 }
  const apart = (hex: string, from: string[]) => from.every((f) => oklabDistance(hex, f) > 0.1)
  const usable = r.all.filter((h) => apart(h, [r.bg]) && contrast(h, r.bg) > 1.25 && hexToOklab(h)[0] > 0.3)
  const ranked = [...new Set([...usable, r.primary, r.accent])].sort((a, b) => warmth(a) - warmth(b))
  const water = warmth(ranked[0]!) < Math.max(-0.02, warmth(r.primary) - 0.06) ? ranked[0]! : r.primary
  const sun = ranked.findLast((h) => apart(h, [water])) ?? r.accent
  const land = usable.findLast((h) => apart(h, [water, sun])) ?? water
  return { water, sun, land, hull: [r.primary, sun].find((h) => apart(h, [water])) ?? r.accent }
}

function tokens(r: Roles): CSSProperties {
  const grounds = [r.bg, r.surface]
  const out: Record<string, string> = {
    '--p-bg': r.bg, '--p-surface': r.surface, '--p-text': r.text, '--p-muted': r.muted, '--p-primary': r.primary, '--p-on-primary': r.onPrimary,
    '--p-accent': r.accent, '--p-on-accent': r.onAccent, '--p-border': r.border, '--p-primary-ink': legible(r.primary, grounds), '--p-accent-ink': legible(r.accent, grounds),
  }
  for (const [k, hex] of Object.entries(scenery(r))) out[`--p-${k}`] = hex
  for (let i = 0; i < 6; i++) {
    out[`--p-s${i + 1}`] = r.series[i % r.series.length]!
    out[`--p-a${i + 1}`] = r.all[Math.round((i * (r.all.length - 1)) / 5)]!
  }
  return out as CSSProperties
}

interface PvProps { roles: Roles; className?: string; children: ReactNode; label: string }
/** Root of a preview: sets the colours, is the container its layout responds to, and sweeps a new palette across itself. */
export class Pv extends Component<PvProps> {
  el = createRef<HTMLElement>()
  // A class because this is the only hook that runs before React touches the page, while the old colours are still there to copy.
  getSnapshotBeforeUpdate(prev: PvProps) {
    return prev.roles !== this.props.roles && this.el.current && isSweep(prev.roles, this.props.roles) ? keepOld(this.el.current) : null
  }
  componentDidUpdate(_: PvProps, __: unknown, old: HTMLElement | null) {
    if (old && this.el.current) sweep(this.el.current, old, this.props.roles)
  }
  render() {
    const { roles, className = '', children, label } = this.props
    return <section ref={this.el} aria-label={label} className={`pv ${className}`} style={tokens(roles)}>{children}</section>
  }
}

/** Calls `frame` every display frame while `ref` is on screen. With reduced motion, or in a still thumbnail, it draws once. */
export function useLoop(ref: RefObject<Element | null>, frame: (t: number, dt: number) => void) {
  const reduced = useReducedMotion()
  const fn = useRef(frame)
  fn.current = frame
  // A layout effect, so the loop is stopped in the same commit that takes the element away.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced || el.closest('[inert]') || typeof IntersectionObserver === 'undefined') return fn.current(8, 0)
    let raf = 0
    let last = 0
    let t = 8
    const tick = (now: number) => {
      // The page can go before this effect is cleaned up.
      if (!ref.current) return
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60)
      last = now
      if (el.closest('[data-covered]')) return
      fn.current((t += dt), dt)
    }
    const io = new IntersectionObserver((es) => {
      cancelAnimationFrame(raf)
      raf = 0
      last = 0
      if (es.at(-1)!.isIntersecting) raf = requestAnimationFrame(tick)
    }, { rootMargin: '80px' })
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [ref, reduced])
}
const VIEW = { once: true, amount: 0.25 } as const
/** Text that climbs out from behind its own baseline, line by line. */
export function Rise({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const reduced = useReducedMotion()
  return (
    <motion.span className={`block overflow-clip pb-[0.34em] -mb-[0.34em] pl-[0.14em] -ml-[0.14em] ${className}`} initial="off" whileInView="on" viewport={VIEW}>
      <motion.span className="block origin-top-left" variants={reduced ? { off: { opacity: 0 }, on: { opacity: 1 } } : { off: { y: '125%', rotate: 5 }, on: { y: '0%', rotate: 0, transition: { ...spring.heavy, delay } } }}>{children}</motion.span>
    </motion.span>
  )
}
/** A picture uncovered from one side while it settles back to size behind the opening. */
export function Reveal({ children, delay = 0, className = '', from = 'bottom' }: { children: ReactNode; delay?: number; className?: string; from?: 'bottom' | 'left' | 'right' }) {
  const reduced = useReducedMotion()
  const shut = { bottom: 'inset(100% 0% 0% 0%)', left: 'inset(0% 100% 0% 0%)', right: 'inset(0% 0% 0% 100%)' }[from]
  return (
    <motion.div className={`overflow-hidden ${className}`} initial="off" whileInView="on" viewport={{ once: true, amount: 0.15 }}>
      <motion.div className="h-full w-full" variants={reduced ? { off: { opacity: 0 }, on: { opacity: 1 } } : { off: { clipPath: shut }, on: { clipPath: 'inset(0% 0% 0% 0%)', transition: { duration: 1.1, ease: curve.surge, delay } } }}>
        <motion.div className="h-full w-full" variants={reduced ? {} : { off: { scale: 1.28 }, on: { scale: 1, transition: { ...spring.heavy, stiffness: 60, delay: delay + 0.15 } } }}>{children}</motion.div>
      </motion.div>
    </motion.div>
  )
}
/** One of a group that slides in from the side, the group gathering pace. */
export function Slide({ i, n, x = -56, y = 0, children, ...rest }: { i: number; n: number; x?: number; y?: number } & HTMLMotionProps<'div'>) {
  const reduced = useReducedMotion()
  return <motion.div initial={reduced ? { opacity: 0 } : { x, y, opacity: 0 }} whileInView={{ x: 0, y: 0, opacity: 1 }} viewport={{ once: true, margin: '0px 80px 0px 80px' }} transition={{ ...spring.glide, delay: cascade(i, n), opacity: { duration: 0.18, ease: curve.land, delay: cascade(i, n) } }} {...rest}>{children}</motion.div>
}

/** A line that draws itself: slow off the mark, fast through the middle, a long brake. */
export function Draw({ delay = 0, ...rest }: { delay?: number } & SVGMotionProps<SVGPathElement>) {
  const reduced = useReducedMotion()
  return <motion.path fill="none" initial={{ pathLength: reduced ? 1 : 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: 0.1 }} transition={{ duration: 1.05, ease: curve.surge, delay }} {...rest} />
}

/** Figures on wheels: each digit rolls to its new value with its own weight. */
export function Roll({ value, className = '' }: { value: string; className?: string }) {
  const reduced = useReducedMotion()
  const chars = [...value]
  return (
    <span className={`inline-flex whitespace-nowrap ${className}`}>
      <span className="sr-only">{value}</span>
      {/* Keyed from the right, so units stay units when a number gains a digit. */}
      {chars.map((ch, i) => {
        const k = chars.length - i
        const d = ch.charCodeAt(0) - 48
        if (d < 0 || d > 9) return <span key={`${k}${ch}`} aria-hidden>{ch}</span>
        return (
          <span key={k} aria-hidden className="relative inline-block overflow-clip normal-nums [overflow-clip-margin:0.06em]" style={{ height: '1em', lineHeight: 1 }}>
            <span className="invisible">0</span>
            <motion.span className="absolute inset-x-0 top-0 flex flex-col text-center" initial={{ y: '0%' }} animate={{ y: `${-d * 10}%` }} transition={reduced ? { duration: 0 } : { ...spring.glide, delay: cascade(k - 1, chars.length, 0.16) }}>
              {Array.from({ length: 10 }, (_, n) => <span key={n} className="block h-[1em]">{n}</span>)}
            </motion.span>
          </span>
        )
      })}
    </span>
  )
}
