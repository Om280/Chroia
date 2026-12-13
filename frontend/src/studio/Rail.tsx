import { motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { spring } from '@/lib/motion'
import type { Color, Take } from '@/lib/types'
import { MAX_COLORS, MIN_COLORS, useStudio } from '@/state/studio'
import { Segmented, Slider, Strip } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { Retry } from './Retry'
import { apply, keepLocked, placeLocks, plain, regenerate, removeColour, useRemote } from './util'

export function RegenerateButton({ className = '' }: { className?: string }) {
  const busy = useStudio((s) => s.busy)
  return <button className={`btn btn-solid ${className}`} onClick={regenerate} aria-busy={busy} title="Regenerate (Space)"><Icon name="refresh" className={busy ? 'animate-spin' : ''} />Regenerate</button>
}

export function Rail() {
  const source = useStudio((s) => s.source)
  const [tab, setTab] = useState<'takes' | 'variations'>('takes')
  const view = source?.takes.length ? tab : 'variations'
  const compose = useCompose()
  return (
    <section aria-label="Takes" className="bg-bg">
      <div className="flex min-h-[52px] flex-wrap items-center gap-x-5 gap-y-2 px-4 max-xl:gap-x-3 py-2">
        <RegenerateButton />
        {source?.takes.length ? (
          <Segmented label="Show" value={view} onChange={setTab} options={[{ value: 'takes', label: 'Takes' }, { value: 'variations', label: 'Variations' }]} />
        ) : <span className="font-[560]">Variations</span>}
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1 max-xl:gap-x-3 max-sm:ml-0 max-sm:w-full max-sm:justify-between">
          {source && source.kind !== 'vibe' && <Fidelity value={compose.fidelity} onChange={(fidelity) => compose.run({ fidelity })} />}
          <Count value={compose.count} min={compose.min} onChange={(count) => compose.run({ count })} />
        </div>
      </div>
      {compose.error && <div className="px-4 pb-2"><Retry message={compose.error} onRetry={() => compose.run({})} /></div>}
      {view === 'takes' ? <Takes /> : <Variations />}
    </section>
  )
}

/** Count and fidelity answer at once on screen; the engine is asked a moment later and only for the last position. */
function useCompose() {
  const { source, colors, takeId } = useStudio()
  const [want, setWant] = useState<{ fidelity?: number; count?: number }>({})
  const [error, setError] = useState<string | null>(null)
  const job = useRef<{ timer?: ReturnType<typeof setTimeout>; ctl?: AbortController }>({})
  const kind = useRef<string | null>(null)
  const take = source?.takes.find((t) => t.id === takeId)
  if (take) kind.current = take.interpretation
  const min = Math.max(MIN_COLORS, colors.filter((c) => c.locked).length)
  const stop = () => { clearTimeout(job.current.timer); job.current.ctl?.abort() }
  useEffect(() => { setWant({}); setError(null); return stop }, [source?.id])

  const run = (patch: { fidelity?: number; count?: number }) => {
    stop()
    if (!source) {
      const s = useStudio.getState()
      if (patch.count && patch.count > colors.length) s.add(colors.length - 1)
      if (patch.count && patch.count < colors.length) removeColour((colors.findLast((c) => !c.locked) ?? colors.at(-1)!).id)
      return
    }
    const next = { ...want, ...patch }
    setWant(next)
    setError(null)
    const ctl = new AbortController()
    job.current.ctl = ctl
    job.current.timer = setTimeout(async () => {
      const now = useStudio.getState().colors
      const count = next.count ?? now.length
      const fidelity = next.fidelity ?? source.fidelity
      try {
        const { takes } = await api.compose(source.id, { count, fidelity, seed: 0, locked: [...placeLocks(now, count)].map(([index, c]) => ({ index, hex: c.hex })) }, ctl.signal)
        const s = useStudio.getState()
        if (ctl.signal.aborted || s.source?.id !== source.id) return
        const pick = takes.find((t) => t.interpretation === kind.current) ?? takes[0]
        if (pick) apply(keepLocked(s.colors, pick.colors), { takeId: pick.id })
        s.setTakes(takes, { fidelity, count })
        setWant({})
      } catch (e) {
        if (!ctl.signal.aborted) setError((e as Error).message)
      }
    }, 180)
  }
  return { run, error, min, fidelity: want.fidelity ?? source?.fidelity ?? 1, count: want.count ?? colors.length }
}

const Fidelity = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
  <div className="w-[172px] xl:w-[280px] sm:max-xl:[&_output]:hidden [&>div]:grid [&>div]:grid-cols-[52px_1fr] xl:[&>div]:grid-cols-[116px_1fr] [&>div]:items-center [&>div]:gap-3 max-sm:w-auto max-sm:flex-1 max-sm:[&>div]:block">
    <Slider label="Fidelity" value={value * 100} min={0} max={100} onChange={(v) => onChange(v / 100)} format={(v) => (v < 34 ? 'Loose' : v < 67 ? 'Close' : 'Faithful')} />
  </div>
)

const Count = ({ value, min, onChange }: { value: number; min: number; onChange: (v: number) => void }) => (
  <div role="group" aria-label="Number of colours" className="flex items-center">
    <button className="btn btn-quiet btn-icon" aria-label="Fewer colours" disabled={value <= min} onClick={() => onChange(value - 1)}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
    <output className="min-w-[68px] whitespace-nowrap text-center tabular-nums">{value} colours</output>
    <button className="btn btn-quiet btn-icon" aria-label="More colours" disabled={value >= MAX_COLORS} onClick={() => onChange(value + 1)}><Icon name="plus" /></button>
  </div>
)

const ROW = 'scroll-thin flex snap-x snap-proximity gap-2 overflow-x-auto scroll-px-4 px-4 pb-3'
function Option({ title, note, colors, current, onPick }: { title: string; note: string; colors: Color[]; current: boolean; onPick: (from: Element) => void }) {
  return (
    <li className="min-w-[140px] flex-1 snap-start">
      <button aria-pressed={current} onClick={(e) => onPick(e.currentTarget)} title={note} className="group/o block w-full text-left">
        <span className="block overflow-hidden"><Strip colors={colors} className="h-11 origin-bottom transition-transform duration-200 ease-[cubic-bezier(.16,1,.3,1)] group-hover/o:scale-y-[1.18] group-active/o:scale-y-[.86]" /></span>
        <motion.span aria-hidden initial={false} animate={{ scaleX: current ? 1 : 0 }} transition={spring.snap} className="block h-[3px] origin-left bg-ink" />
        <span className="mt-1.5 flex items-center gap-1.5 whitespace-nowrap font-[560]"><span className="truncate">{title}</span>{current && <Icon name="check" size={13} />}</span>
        <span className="line-clamp-2 pr-3 text-[13px] leading-[1.35] text-ink-2 max-sm:line-clamp-1">{note}</span>
      </button>
    </li>
  )
}

function Takes() {
  const source = useStudio((s) => s.source)
  const takeId = useStudio((s) => s.takeId)
  // Only locked colours show in a take, so dragging an unlocked one leaves the strips alone.
  const locks = useStudio((s) => s.colors.map((c) => (c.locked ? c.hex + c.weight : '')).join())
  const colors = useMemo(() => useStudio.getState().colors, [locks])
  return (
    <ul className={ROW}>
      {source!.takes.map((t) => {
        const shown = keepLocked(colors, t.colors)
        return <Option key={t.id} title={t.title} note={t.rationale} colors={shown} current={t.id === takeId} onPick={(from) => apply(keepLocked(useStudio.getState().colors, t.colors), { takeId: t.id }, from)} />
      })}
    </ul>
  )
}

function Variations() {
  const colors = useStudio((s) => s.colors)
  /* The strips stay put while you try them, so Lighter and Deeper can be compared from the same start. Any other edit starts afresh. */
  const [base, setBase] = useState(colors)
  const applied = useRef(colors)
  useEffect(() => { if (colors !== applied.current) { applied.current = colors; setBase(colors) } }, [colors])
  const { data, error, loading, retry } = useRemote<{ takes: Take[] }>(JSON.stringify(plain(base)), (signal) => api.variations(plain(base), signal), 300)
  const pick = (next: Color[], from: Element) => { apply(next, {}, from); applied.current = useStudio.getState().colors }
  const same = (next: Color[]) => next.length === colors.length && next.every((c, i) => c.hex === colors[i]!.hex)
  return (
    <div className="min-h-[122px]">
        {error ? <div className="px-4 pb-4"><Retry message={error} onRetry={retry} /></div> : (
          <ul className={`${ROW} transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
            <Option title="Yours" note="The palette before any variation." colors={base} current={same(base)} onPick={(from) => pick(base, from)} />
            {data ? data.takes.map((t) => <Option key={t.id} title={t.title} note={t.rationale} colors={t.colors} current={same(t.colors) && !same(base)} onPick={(from) => pick(t.colors, from)} />)
              : Array.from({ length: 6 }, (_, i) => <li key={i} className="min-w-[140px] flex-1"><span className="block h-11 animate-pulse bg-sunken" /><span className="mt-3 block h-3 w-20 bg-sunken" /></li>)}
          </ul>
        )}
    </div>
  )
}
