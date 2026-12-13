import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { spring } from '@/lib/motion'
import { isLive, useWave } from './wave'

interface Coat { key: number; hex: string; name: string; up: boolean; delay: number }

/** One column's paint. A new colour is poured over the old one behind a moving edge, and the writing changes as the edge
    passes it. Pouring again before the last coat has landed lays another one on top. */
export function Paint({ hex, name, delay, children }: { hex: string; name: string; delay: () => number; children: (hex: string, name: string, top: boolean) => ReactNode }) {
  const [coats, setCoats] = useState<Coat[]>([{ key: 0, hex, name, up: false, delay: 0 }])
  const next = useRef(1)
  const wrote = useRef(name)
  const wait = useRef(delay)
  wait.current = delay
  useLayoutEffect(() => {
    const old = wrote.current
    setCoats((c) => {
      const top = c.at(-1)!
      if (top.hex === hex) return c
      if (isLive()) return [...c.slice(0, -1), { ...top, hex }]
      // The old coat keeps the name it had.
      const under = [...c.slice(0, -1), { ...top, name: old }].slice(-4)
      return [...under, { key: next.current++, hex, name, up: useWave.getState().up, delay: wait.current() }]
    })
    // Only a new colour pours; a new name is just written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hex])
  useEffect(() => { wrote.current = name }, [name])
  // Under a moving hand the new hex is painted in this very frame, not one state update later.
  const shown = coats.map((c, i) => (i < coats.length - 1 ? c : isLive() ? { ...c, hex, name } : c.hex === hex ? { ...c, name } : { ...c, name: wrote.current }))
  return shown.map((c, i) => (
    <Pour key={c.key} coat={c} first={c.key === 0} onLanded={() => setCoats((all) => { const at = all.findIndex((x) => x.key === c.key); return at > 0 ? all.slice(at) : all })}>
      {children(c.hex, c.name, i === shown.length - 1)}
    </Pour>
  ))
}

function Pour({ coat, first, onLanded, children }: { coat: Coat; first: boolean; onLanded: () => void; children: ReactNode }) {
  const reduced = useReducedMotion()
  const left = useMotionValue(first || reduced ? 0 : 1)
  const opacity = useMotionValue(reduced && !first ? 0 : 1)
  const side = coat.up ? 1 : -1
  const y = useTransform(left, (v) => `calc(${v * side * 100}% + ${v * side * 44}px)`)
  const still = useTransform(left, (v) => `calc(${-v * side * 100}% - ${v * side * 44}px)`)
  const done = useRef(onLanded)
  done.current = onLanded
  useEffect(() => {
    if (first) return
    const run = reduced ? animate(opacity, 1, { duration: 0.18, onComplete: () => done.current() }) : animate(left, 0, { ...spring.heavy, delay: coat.delay, onComplete: () => done.current() })
    return () => run.stop()
    // Runs once per coat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const paint = { background: coat.hex }
  return (
    <motion.div className="absolute inset-0" style={{ y, opacity, ...paint }}>
      {/* The rounded lip leads; the tail is spare paint for when the coat swings past its mark. */}
      {!first && <span aria-hidden className={`absolute -inset-x-[20%] h-20 rounded-[50%] ${coat.up ? '-top-10' : '-bottom-10'}`} style={paint} />}
      {!first && <span aria-hidden className={`absolute inset-x-0 h-1/3 ${coat.up ? 'top-full -mt-px' : 'bottom-full -mb-px'}`} style={paint} />}
      <div className="absolute inset-0 overflow-hidden"><motion.div className="absolute inset-0" style={{ y: still }}>{children}</motion.div></div>
    </motion.div>
  )
}
