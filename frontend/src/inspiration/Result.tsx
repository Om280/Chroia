import { motion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { cascade, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import type { Source } from '@/lib/types'
import { Takes } from '@/mood/Takes'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { problemOf, usage } from './errors'
import { Notice } from './Notice'
import { Stage } from './Stage'

const bond = (v: number) => (v > 0.7 ? 'These pictures belong together. Most of them share the same colours.' : v > 0.4 ? 'There is a common thread, with some pictures going their own way.' : 'These pictures pull in different directions, so the palette is a negotiation between them.')

export function Result({ title, images, source, error, onRetry, onBack }: { title: string; images: string[]; source: Source | null; error: unknown; onRetry: () => void; onBack: () => void }) {
  const go = useNavigate()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (source) heading.current?.focus({ preventScroll: true }) }, [source])
  const a = source?.analysis
  const readable = a?.images.filter((i) => i.ok).length ?? 0
  const common = a ? [...a.clusters].sort((x, y) => y.image_share - x.image_share || y.weight - x.weight).slice(0, 6) : []
  const given = new Map(source?.takes.flatMap((t) => t.colors.map((c) => [c.hex, c.name] as const)))
  const names = namePalette(common.map((c) => ({ hex: c.hex, name: given.get(c.hex) })))
  return (
    <div>
      {!error && <Stage images={images} source={source} />}
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 px-[var(--gutter)] py-8 md:py-10">
        <div className="min-w-0 max-w-[900px]">
          <h1 ref={heading} tabIndex={-1} className="display text-[clamp(36px,5.6vw,88px)] outline-none [overflow-wrap:anywhere]">{error ? 'No palette yet' : source ? source.title : title}</h1>
          <div className="mt-4 text-[16px] text-ink-2" role="status">
            {source?.pinterest ? <p>{usage(source.pinterest).join(' ')}{source.pinterest.sample && ' These are sample boards, not a Pinterest account.'}</p> : !error && !source && <p>A large board can take a little while.</p>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-lg" onClick={onBack}>{source || error ? <><Icon name="back" /> Back to the Pins</> : 'Cancel'}</button>
          {source && <button className="btn btn-solid btn-lg" onClick={() => { useStudio.getState().openSource(source); void go('/studio') }}>Open in Studio</button>}
        </div>
      </div>
      {!!error && <Notice problem={problemOf(error)} onRetry={onRetry} />}

      {a && (
        <div className="grid gap-x-14 gap-y-12 border-t border-line px-[var(--gutter)] py-12 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1.3fr]">
          <section>
            <h2 className="title text-[24px]">Cohesion</h2>
            <p className="display mt-4 text-[clamp(64px,7vw,104px)]">{Math.round(a.cohesion * 100)}<span className="text-[0.45em]">%</span></p>
            <p className="mt-3 max-w-[36ch] text-[15px] text-ink-2">{readable > 1 ? bond(a.cohesion) : 'One picture always agrees with itself. Add more to see what they share.'}</p>
          </section>
          <section>
            <h2 className="title mb-4 text-[24px]">Colour families</h2>
            <ul className="grid gap-2.5">
              {a.families.slice(0, 7).map((f, i, all) => (
                <li key={f.name} className="grid grid-cols-[76px_1fr_36px] items-center gap-3">
                  <span className="capitalize">{f.name}</span>
                  <span className="h-2.5 bg-sunken" aria-hidden><motion.span className="block h-full origin-left bg-ink" style={{ width: `${f.weight * 100}%` }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ ...spring.heavy, delay: cascade(i, all.length) }} /></span>
                  <span className="value text-right">{f.weight < 0.01 ? '<1' : Math.round(f.weight * 100)}%</span>
                </li>
              ))}
            </ul>
          </section>
          {readable > 1 && (
            <section className="md:col-span-2 lg:col-span-1">
              <h2 className="title mb-4 text-[24px]">Colours they share</h2>
              <ul>
                {common.map((c, i) => (
                  <li key={i} className="flex items-center gap-4 border-t border-line first:border-t-0">
                    <span className="h-12 w-20 shrink-0" style={{ background: c.hex }} aria-hidden />
                    <span className="min-w-0 truncate">{names[i]}</span>
                    <span className="ml-auto shrink-0 text-ink-2">in {Math.round(c.image_share * readable)} of {readable}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {source && (
        <section className="border-t border-line pb-16">
          <h2 className="title px-[var(--gutter)] pb-5 pt-10 text-[clamp(24px,2.6vw,36px)]">Ways to read it</h2>
          <Takes source={source} />
        </section>
      )}
    </div>
  )
}
