import { useMotionValue, useReducedMotion, useSpring } from 'framer-motion'
import { useEffect, useRef, type PointerEvent } from 'react'

/* One vocabulary of weight. Anything a hand touches uses a spring, so it keeps its velocity when interrupted;
   staged moments use curves that gather speed before they land. */
export const spring = {
  /** Toggles, presses, small UI. */
  snap: { type: 'spring', stiffness: 620, damping: 38, mass: 0.8 },
  /** Panels, columns, layout changes. */
  glide: { type: 'spring', stiffness: 230, damping: 27, mass: 1 },
  /** Large colour fields and pictures: slow to start, settles with a little overshoot. */
  heavy: { type: 'spring', stiffness: 130, damping: 19, mass: 1.35 },
} as const
export const curve = {
  /** Gathers speed and leaves. Exits only. */
  launch: [0.7, 0, 0.84, 0],
  /** Arrives fast, brakes long. */
  land: [0.16, 1, 0.3, 1],
  /** Builds, peaks, brakes: for travel between two places. */
  surge: [0.83, 0, 0.12, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>

/** Stagger whose gaps shrink, so a group accelerates instead of ticking. `span` is the delay of the last item. */
export const cascade = (i: number, count: number, span = 0.32) => (count < 2 ? 0 : span * Math.sqrt(i / (count - 1)))

/** Pointer attraction with real inertia. Spread on a motion element. */
export function useMagnet(strength = 0.28) {
  const reduced = useReducedMotion()
  const x = useSpring(useMotionValue(0), { stiffness: 260, damping: 16, mass: 0.6 })
  const y = useSpring(useMotionValue(0), { stiffness: 260, damping: 16, mass: 0.6 })
  return {
    style: { x, y },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (reduced || e.pointerType !== 'mouse') return
      const r = e.currentTarget.getBoundingClientRect()
      x.set((e.clientX - (r.left - x.get()) - r.width / 2) * strength)
      y.set((e.clientY - (r.top - y.get()) - r.height / 2) * strength)
    },
    onPointerLeave: () => { x.set(0); y.set(0) },
  }
}

/** Inertial wheel scrolling for long, narrative pages. Never for tools with their own panes. */
export function useInertialScroll() {
  const reduced = useReducedMotion()
  const ref = useRef<{ destroy: () => void } | null>(null)
  useEffect(() => {
    if (reduced || !matchMedia('(pointer: fine)').matches) return
    let dead = false
    void import('lenis').then(({ default: Lenis }) => { if (!dead) ref.current = new Lenis({ lerp: 0.085, autoRaf: true, allowNestedScroll: true }) })
    return () => { dead = true; ref.current?.destroy(); ref.current = null }
  }, [reduced])
}
