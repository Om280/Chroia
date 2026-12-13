import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'framer-motion'
import type { PointerEvent } from 'react'
import { format, readableOn } from '@/lib/color'
import { cascade, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import type { Color } from '@/lib/types'

const TUG = 0.06
/** A palette hung from its top edge. It drops in, swings with the page's speed and stretches when it is pulled. */
export function Hanging({ colors, index, sway, label, onClick }: { colors: Color[]; index: number; sway: MotionValue<number>; label: string; onClick: () => void }) {
  const reduced = useReducedMotion()
  const names = namePalette(colors)
  const share = colors.map((c) => Math.max(c.weight, 0.08))
  const sum = share.reduce((a, b) => a + b, 0)
  const own = useMotionValue(0)
  // Neighbours answer the same push by different amounts, so a row never moves as a block.
  const rotate = useTransform([own, sway], ([a, b]: number[]) => a! + b! * (0.7 + ((index * 5) % 7) * 0.1) * (index % 2 ? -1 : 1))
  const nudge = (e: PointerEvent) => {
    if (reduced || e.pointerType !== 'mouse') return
    animate(own, 0, { type: 'spring', stiffness: 62, damping: 4.6, mass: 1.1, velocity: Math.max(-38, Math.min(38, -e.movementX * 5)) })
  }
  let top = 0
  return (
    <motion.div className="origin-top" initial={reduced ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true, amount: 'some', margin: '0px 0px 400px 0px' }} transition={{ ...spring.heavy, delay: cascade(index % 4, 4, 0.22) }}>
      <motion.button style={{ rotate }} initial="rest" whileHover={reduced ? undefined : 'tug'} whileFocus={reduced ? undefined : 'tug'} whileTap={reduced ? undefined : 'pull'} onPointerEnter={nudge} onClick={onClick} aria-label={label}
        className="relative block h-[clamp(300px,50vh,540px)] w-full origin-top">
        {colors.map((c, i) => {
          const height = share[i]! / sum
          const at = top
          top += height
          const move = (k: number) => ({ y: `${(at / height) * k * 100}%` })
          const t = { type: 'spring', stiffness: 260, damping: 11, mass: 0.9 } as const
          return (
            <motion.span key={i} className="absolute inset-x-0 block" style={{ top: `${at * 100}%`, height: `${height * 100}%` }} variants={{ rest: move(0), tug: move(TUG), pull: move(TUG * 1.7) }} transition={t}>
              <motion.span className="absolute inset-x-0 -top-px bottom-0 block origin-top" style={{ background: c.hex }} variants={{ rest: { scaleY: 1 }, tug: { scaleY: 1 + TUG }, pull: { scaleY: 1 + TUG * 1.7 } }} transition={t} />
              <span className="relative flex items-baseline justify-between gap-3 overflow-hidden px-3 py-2 text-left" style={{ color: readableOn(c.hex) }}>
                <span className="truncate font-[540]">{names[i]}</span><span className="value">{format.hex(c.hex)}</span>
              </span>
            </motion.span>
          )
        })}
      </motion.button>
    </motion.div>
  )
}
