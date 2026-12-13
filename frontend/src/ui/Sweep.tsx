import { motion, useReducedMotion } from 'framer-motion'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { cascade, curve } from '@/lib/motion'
import { useIngest } from '@/state/ingest'
import { useStudio } from '@/state/studio'

/** Page change: the current palette covers the window and its columns shoot upwards. The new page is already live underneath. */
export function Sweep() {
  const { pathname } = useLocation()
  const reduced = useReducedMotion()
  const first = useRef(pathname)
  const [run, setRun] = useState(0)
  useLayoutEffect(() => {
    if (first.current === pathname) return
    first.current = pathname
    if (!reduced && useIngest.getState().stage === 'idle') setRun((n) => n + 1)
  }, [pathname, reduced])
  const colors = useStudio((s) => s.colors)
  if (!run) return null
  return (
    <div key={run} aria-hidden className="pointer-events-none fixed inset-0 z-40 flex overflow-hidden">
      {colors.map((c, i) => (
        <motion.span key={c.id} className="h-full origin-top will-change-transform" style={{ background: c.hex, flex: `${Math.max(c.weight, 0.06)} 0 0`, marginRight: -1 }}
          initial={{ y: '0%' }} animate={{ y: '-101%' }} transition={{ duration: 0.72, ease: curve.surge, delay: cascade(i, colors.length, 0.2) }} />
      ))}
    </div>
  )
}
