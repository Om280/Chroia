import { animate, useReducedMotion, type MotionValue, type Transition } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { create } from 'zustand'

/** Where the next coat of paint comes from. `at` is a point on screen (null: the leading edge); `beat` ticks once per wave. */
export const useWave = create<{ beat: number; up: boolean; at: { x: number; y: number } | null }>(() => ({ beat: 0, up: false, at: null }))
export const sendWave = (up: boolean, from?: Element | null) => {
  const r = from?.getBoundingClientRect()
  useWave.setState((s) => ({ beat: s.beat + 1, up, at: r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null }))
}
/** Delay for a column: the front leaves the origin and gathers speed, like `cascade` but by distance. */
export function waveDelay(el: HTMLElement | null, group: HTMLElement | null, wide: boolean, span = 0.36) {
  if (!el || !group) return 0
  const { at } = useWave.getState()
  const [r, g] = [el.getBoundingClientRect(), group.getBoundingClientRect()]
  const [size, mid, from] = wide
    ? [g.width, r.left + r.width / 2, at?.x ?? g.left]
    : [g.height, r.top + r.height / 2, at?.y ?? g.top]
  return span * Math.sqrt(Math.min(1, Math.abs(mid - from) / (size || 1)))
}

export const isLive = () => 'live' in document.documentElement.dataset

/** Moves a value to `target` with weight, keeping its velocity when interrupted. Follows at once while a hand is on a control. */
export function useFollow(value: MotionValue<number>, target: number, transition: Transition) {
  const reduced = useReducedMotion()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; if (value.get() === target) return }
    if (reduced || isLive()) value.jump(target)
    else animate(value, target, transition)
    // The transition only matters at the moment the target moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, target, reduced])
  useEffect(() => () => value.stop(), [value])
}
