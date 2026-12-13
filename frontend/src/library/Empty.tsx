import { motion, type Variants } from 'framer-motion'
import { useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { readableOn } from '@/lib/color'
import { cascade, spring } from '@/lib/motion'
import { ACCEPT, ingestImage } from '@/state/ingest'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'

const MotionLink = motion.create(Link)
const ROW = 'relative flex w-full items-center justify-between gap-6 overflow-hidden border-t border-line px-[var(--gutter)] py-6 text-left -outline-offset-2 md:py-9'
const wave: Variants = {
  rest: ({ i, n }: { i: number; n: number }) => ({ scaleX: 0, transition: { ...spring.glide, delay: cascade(n - 1 - i, n, 0.12) } }),
  on: ({ i, n }: { i: number; n: number }) => ({ scaleX: 1, transition: { ...spring.glide, delay: cascade(i, n, 0.2) } }),
}
const row = { initial: 'rest', animate: 'rest', whileHover: 'on', whileFocus: 'on', whileTap: 'on' } as const

/** The palette in hand runs across the row and stops on one of its colours. */
function Line({ title, body, shift }: { title: string; body: string; shift: number }) {
  const colors = useStudio((s) => s.colors)
  const run = colors.map((_, i) => colors[(i + shift) % colors.length]!.hex)
  const last = readableOn(run.at(-1) ?? '#141414')
  return (
    <>
      {run.map((hex, i) => <motion.span key={i} aria-hidden className="absolute inset-0 origin-left" style={{ background: hex }} custom={{ i, n: run.length }} variants={wave} />)}
      <motion.span className="relative" variants={{ rest: { x: 0, color: 'var(--ink)' }, on: { x: 18, color: last } }} transition={{ ...spring.heavy, color: { duration: 0.12, delay: 0.12 } }}>
        <span className="display block text-[clamp(32px,6.6vw,112px)]">{title}</span>
        <span className="mt-2.5 block text-[16px]">{body}</span>
      </motion.span>
      <motion.span className="relative shrink-0" variants={{ rest: { x: 0, color: 'var(--ink)' }, on: { x: -14, color: last } }} transition={{ ...spring.heavy, color: { duration: 0.12, delay: 0.16 } }}><Icon name="arrow" size={32} /></motion.span>
    </>
  )
}

/** An empty shelf offers the three ways to fill it. */
export function Empty({ title, body }: { title: string; body: string }) {
  const go = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  return (
    <div className="pb-24 pt-4">
      <div className="px-[var(--gutter)]">
        <h2 className="title text-[24px]">{title}</h2>
        <p className="mb-10 mt-2 max-w-[56ch] text-[16px] text-ink-2">{body}</p>
      </div>
      <input ref={file} type="file" accept={ACCEPT} hidden onChange={(e) => { void ingestImage(e.target.files?.[0], go); e.target.value = '' }} />
      <motion.button className={ROW} {...row} onClick={() => file.current!.click()}><Line shift={0} title="Read an image" body="Choose a picture, or drop one anywhere on this page." /></motion.button>
      <MotionLink className={ROW} {...row} to="/mood"><Line shift={1} title="Describe a mood" body="A sentence is enough." /></MotionLink>
      <MotionLink className={`${ROW} border-b`} {...row} to="/inspiration"><Line shift={2} title="Gather Pins" body="Compose one palette from a whole Pinterest board." /></MotionLink>
    </div>
  )
}
