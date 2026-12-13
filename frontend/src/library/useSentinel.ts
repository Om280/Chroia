import { useEffect, useRef } from 'react'

/** Calls `more` when the element comes near the screen. Lists also keep a button, for when this can't run. */
export function useSentinel<T extends HTMLElement>(on: boolean, more: () => void) {
  const ref = useRef<T>(null)
  const latest = useRef(more)
  latest.current = more
  useEffect(() => {
    if (!on || !ref.current || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) latest.current() }, { rootMargin: '900px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [on])
  return ref
}
