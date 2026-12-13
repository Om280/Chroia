import { motion } from 'framer-motion'
import { useNavigate } from 'react-router'
import { format, readableOn } from '@/lib/color'
import { cascade, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import type { Color, Source } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'

/** A palette at full width, in proportion. Its colours shoot in from the left, the furthest first, and run into each other as they settle. */
export function Band({ colors, className }: { colors: Color[]; className: string }) {
  const names = namePalette(colors)
  const share = colors.map((c) => Math.max(c.weight, 0.06))
  return (
    <motion.span className={`relative flex w-full overflow-hidden ${className}`} initial="away" whileInView="home" viewport={{ once: true, amount: 0.25 }}>
      {colors.map((c, i) => {
        const reach = share.slice(0, i + 1).reduce((a, b) => a + b, 0) / share[i]!
        return (
          <motion.span key={i} variants={{ away: { x: `${-reach * 100 - 2}%` }, home: { x: '0%' } }} transition={{ ...spring.heavy, delay: cascade(colors.length - 1 - i, colors.length, 0.26) }}
            className="@container relative flex min-w-0 items-end"
            // The bleed to the left fills the gap when a colour overshoots; earlier colours lie on top of it.
            style={{ background: c.hex, boxShadow: `-9vw 0 0 ${c.hex}`, zIndex: colors.length - i, color: readableOn(c.hex), flex: `${share[i]} 0 0` }}>
            <span className={`hidden min-w-0 py-3 pr-2 text-left @min-[104px]:block ${i ? 'pl-3' : 'pl-[var(--gutter)]'}`}>
              <span className="block truncate font-[540]">{names[i]}</span>
              <span className="value block">{format.hex(c.hex)}</span>
            </span>
          </motion.span>
        )
      })}
    </motion.span>
  )
}

/** Every take of a source, edge to edge. Choosing one opens it in the Studio. */
export function Takes({ source }: { source: Source }) {
  const go = useNavigate()
  return (
    <ul>
      {source.takes.map((t, i) => (
        <li key={`${source.id}${t.id}`} className="border-b border-line">
          <button className="group block w-full text-left -outline-offset-2" aria-label={`Open ${t.title} in the Studio`} onClick={() => { useStudio.getState().openSource(source, t.id); void go('/studio') }}>
            <Band colors={t.colors} className={i ? 'h-[clamp(120px,20vh,200px)]' : 'h-[clamp(220px,46vh,460px)]'} />
            <span className="grid gap-x-8 gap-y-1 px-[var(--gutter)] pb-7 pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto]">
              <span className="title text-[24px]">{t.title}</span>
              <span className="max-w-[68ch] text-[15px] text-ink-2">{t.rationale}</span>
              <span className="flex items-center gap-2 self-start pt-1 font-[550]">Open in Studio <Icon name="arrow" className="transition-transform duration-300 ease-out group-hover:translate-x-2" /></span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
