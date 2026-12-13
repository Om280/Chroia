import { animate } from 'framer-motion'
import { useCallback, useEffect, useRef } from 'react'
import { spring } from '@/lib/motion'

/** A native horizontal scroller that a mouse can also throw. Touch, wheel and keyboard focus keep working as the platform does them. */
export function useFling<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const stop = useRef(() => {})
  /** Travels to a position, and yields to the next hand or wheel. */
  const go = useCallback((left: number) => {
    const el = ref.current
    if (!el) return
    stop.current()
    const x = Math.min(left, el.scrollWidth - el.clientWidth)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.scrollLeft = x; return }
    const c = animate(el.scrollLeft, x, { ...spring.glide, onUpdate: (v) => { el.scrollLeft = v } })
    stop.current = () => c.stop()
  }, [])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let down = false
    let moved = 0
    let x0 = 0
    let s0 = 0
    let last = 0
    let at = 0
    let v = 0
    const press = (e: PointerEvent) => {
      stop.current()
      moved = 0
      if (e.pointerType !== 'mouse' || e.button) return
      down = true
      x0 = last = e.clientX
      s0 = el.scrollLeft
      at = e.timeStamp
      v = 0
    }
    const move = (e: PointerEvent) => {
      if (!down) return
      moved = Math.max(moved, Math.abs(e.clientX - x0))
      if (moved < 5) return
      el.scrollLeft = s0 - (e.clientX - x0)
      v = v * 0.6 + ((last - e.clientX) / Math.max(1, e.timeStamp - at)) * 400
      last = e.clientX
      at = e.timeStamp
    }
    const release = (e: PointerEvent) => {
      if (!down) return
      down = false
      if (moved < 5 || e.timeStamp - at > 90 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      // Inertia only reads where it starts, but framer skips an animation whose ends are equal.
      const c = animate(el.scrollLeft, el.scrollLeft + 1, { type: 'inertia', velocity: v, power: 0.7, timeConstant: 380, onUpdate: (x) => { el.scrollLeft = x } })
      stop.current = () => c.stop()
    }
    // A throw that ends on an item is not a click on it. Keyboard clicks have no detail.
    const click = (e: MouseEvent) => { if (moved >= 5 && e.detail) { e.preventDefault(); e.stopPropagation() } }
    const halt = () => stop.current()
    const still = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', press)
    el.addEventListener('wheel', halt, { passive: true })
    el.addEventListener('click', click, true)
    el.addEventListener('dragstart', still)
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      halt()
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('wheel', halt)
      el.removeEventListener('click', click, true)
      el.removeEventListener('dragstart', still)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])
  return [ref, go] as const
}
