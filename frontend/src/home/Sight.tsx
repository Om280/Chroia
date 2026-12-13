import { motion, useScroll, useSpring, useTransform } from 'framer-motion'
import { useRef } from 'react'
import { Kinetic } from '@/ui/Kinetic'
import { contrast, simulate, type Vision } from '@/lib/color'
import type { Work } from './works'

const ROWS: [Vision, string][] = [['normal', 'Typical vision'], ['deuteranopia', 'Deuteranopia'], ['protanopia', 'Protanopia'], ['tritanopia', 'Tritanopia'], ['achromatopsia', 'Achromatopsia']]

/** Rows shoot in from the right, each starting later and travelling faster than the one above. */
function Row({ work, vision, label, i }: { work: Work; vision: Vision; label: string; i: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.45'] })
  const x = useSpring(useTransform(scrollYProgress, [0, 1], [`${34 + i * 16}%`, '0%'], { ease: (t) => 1 - (1 - t) ** 3 }), { stiffness: 120, damping: 20, mass: 0.9 })
  return (
    <div ref={ref} className="relative flex-1 overflow-hidden">
      <motion.div style={{ x }} className="flex h-full min-h-[84px]">
        {work.colors.map((c, k) => <span key={k} className="tint flex-1" style={{ background: simulate(c.hex, vision) }} />)}
      </motion.div>
      <span className="absolute bottom-2 left-2 bg-surface px-2 py-1 text-[13px] font-[540]">{label}</span>
    </div>
  )
}

export function Sight({ work }: { work: Work }) {
  const hexes = work.colors.map((c) => c.hex)
  let best = { r: 0, a: hexes[0]!, b: hexes[0]! }
  for (const a of hexes) for (const b of hexes) if (contrast(a, b) > best.r) best = { r: contrast(a, b), a, b }
  return (
    <section className="overflow-hidden mt-[clamp(96px,18vh,200px)] grid lg:grid-cols-[5fr_7fr]">
      <div className="flex flex-col justify-between gap-16 px-[var(--gutter)] pb-10">
        <h2 className="display text-[clamp(38px,5vw,88px)]"><Kinetic inView text="Beautiful to everyone who looks" /></h2>
        <p className="max-w-[44ch] text-[18px] leading-[1.45] text-ink-2">CHROIA measures contrast, balance and harmony, shows your palette through other eyes, and suggests the smallest change that fixes a problem.</p>
      </div>
      <div className="flex min-h-[520px] flex-col">
        {ROWS.map(([vision, label], i) => (
          <Row key={vision} work={work} vision={vision} label={label} i={i} />
        ))}
        <div className="tint flex items-baseline justify-between gap-4 px-4 py-5 md:px-6" style={{ background: best.a, color: best.b }}>
          <span className="title text-[clamp(20px,2vw,32px)]">Strongest pair</span>
          <span className="title text-[clamp(20px,2vw,32px)] tabular-nums">{best.r.toFixed(1)}:1</span>
        </div>
      </div>
    </section>
  )
}
