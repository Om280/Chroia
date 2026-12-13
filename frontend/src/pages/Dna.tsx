import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Helix } from '@/dna/Helix'
import { Picker } from '@/dna/Picker'
import { parseSide, resolveSide, type Resolved } from '@/dna/sides'
import { ApiError, api } from '@/lib/api'
import { format, mixOklab } from '@/lib/color'
import { curve, useMagnet } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import type { Comparison } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { Kinetic } from '@/ui/Kinetic'

type Slot = { state: 'empty' } | { state: 'busy' } | { state: 'gone' } | { state: 'ready'; side: Resolved }

function useSide(value: string | null): Slot {
  const [slot, setSlot] = useState<Slot>({ state: 'empty' })
  useEffect(() => {
    const ref = parseSide(value)
    if (!ref) return setSlot({ state: value ? 'gone' : 'empty' })
    let live = true
    // A palette already on screen stays until the next one arrives.
    setSlot((s) => (s.state === 'ready' ? s : { state: 'busy' }))
    resolveSide(ref).then((side) => live && setSlot({ state: 'ready', side }), () => live && setSlot({ state: 'gone' }))
    return () => { live = false }
  }, [value])
  return slot
}

const nearness = (d: number) => (d < 1 ? 'the same to the eye' : d < 3 ? 'nearly the same' : d < 6 ? 'close' : 'related')

/** The number winds up with the strands. */
function Count({ to }: { to: number }) {
  const reduced = useReducedMotion()
  const v = useMotionValue(0)
  const text = useTransform(v, (x) => Math.round(Math.max(0, x)))
  useEffect(() => {
    if (reduced) return v.set(to)
    const c = animate(v, to, { duration: 2.1, ease: curve.surge })
    return () => c.stop()
  }, [to, reduced, v])
  return <motion.span>{text}</motion.span>
}

export default function Dna() {
  const magnet = useMagnet()
  const go = useNavigate()
  const [params, setParams] = useSearchParams()
  const pa = params.get('a') ?? 'current'
  const pb = params.get('b')
  const slots = { a: useSide(pa), b: useSide(pb) }
  const a = slots.a.state === 'ready' ? slots.a.side : null
  const b = slots.b.state === 'ready' ? slots.b.side : null
  const [picking, setPicking] = useState<'a' | 'b' | null>(null)
  const [result, setResult] = useState<Comparison | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setResult(null)
    setError(null)
    if (!a || !b) return
    let live = true
    api.compare(a.side, b.side).then((r) => live && setResult(r), (e) => live && setError(e instanceof ApiError ? e.message : 'The comparison didn’t work. Try again.'))
    return () => { live = false }
  }, [a, b, attempt])

  const set = (next: { a: string; b: string | null }) => setParams(next.b ? { a: next.a, b: next.b } : { a: next.a }, { replace: true })
  const colorsA = result?.a ?? a?.colors ?? null
  const colorsB = result?.b ?? b?.colors ?? null
  const shared = result?.shared.map((s) => ({ ...s, from: result.a[s.a]!, to: result.b[s.b]! })) ?? []
  const openShared = () => {
    const colors = shared.map((s) => ({ hex: mixOklab(s.from.hex, s.to.hex, 0.5), weight: (s.from.weight + s.to.weight) / 2, locked: false, name: null }))
    const sum = colors.reduce((n, c) => n + c.weight, 0) || 1
    useStudio.getState().load(colors.map((c) => ({ ...c, weight: c.weight / sum })), { title: `${a!.title} and ${b!.title}`.slice(0, 120), takeId: null, savedId: null, source: null })
    void go('/studio')
  }
  const head = (key: 'a' | 'b') => {
    const s = slots[key]
    const name = `palette ${key.toUpperCase()}`
    return (
      <div className={`flex min-w-0 items-start gap-3 ${key === 'b' ? 'flex-row-reverse text-right' : ''}`}>
        {s.state === 'ready' && s.side.thumb && <img src={s.side.thumb} alt="" className="hidden size-16 shrink-0 object-cover md:block" />}
        <div className="min-w-0">
          <p className="title line-clamp-2 text-[clamp(17px,1.9vw,26px)] [overflow-wrap:anywhere]">{s.state === 'ready' ? s.side.title : s.state === 'busy' ? 'Loading' : `P${name.slice(1)}`}</p>
          {s.state === 'gone' && <p role="alert" className="mt-1 text-ink-2">That palette isn’t here any more.</p>}
          <button className={`btn btn-quiet mt-1 ${key === 'b' ? '-mr-3.5' : '-ml-3.5'}`} aria-label={`${s.state === 'ready' ? 'Change' : 'Choose'} ${name}`} onClick={() => setPicking(key)}>{s.state === 'ready' ? 'Change' : 'Choose'} <Icon name="down" /></button>
        </div>
      </div>
    )
  }
  const only = (key: 'a' | 'b') => {
    const colors = result![key]
    const list = result![key === 'a' ? 'only_a' : 'only_b'].map((i) => colors[i]!)
    const names = namePalette(colors)
    return (
      <section className="min-w-0">
        <h2 className="title mb-4 text-[24px] [overflow-wrap:anywhere]">Only in {slots[key].state === 'ready' ? slots[key].side.title : key.toUpperCase()}</h2>
        {list.length ? (
          <ul>{list.map((c, i) => (
            <li key={i} className="flex items-center gap-4 border-t border-line py-3">
              <span className="h-11 w-14 shrink-0" style={{ background: c.hex }} aria-hidden />
              <span className="min-w-0 truncate">{names[colors.indexOf(c)]}</span>
              <span className="value ml-auto">{format.hex(c.hex)}</span>
            </li>
          ))}</ul>
        ) : <p className="border-t border-line py-3 text-ink-2">Nothing. Every colour has a partner.</p>}
      </section>
    )
  }

  return (
    <div className="pb-24">
      <h1 className="sr-only">Palette DNA</h1>
      <div className="relative flex h-dvh min-h-[640px] flex-col overflow-hidden pt-[var(--nav-h)]">
        <Helix a={colorsA} b={colorsB} result={result} className="absolute inset-x-0 bottom-[190px] top-[calc(var(--nav-h)+84px)] h-[calc(100%-var(--nav-h)-274px)] w-full md:bottom-[150px] md:top-[calc(var(--nav-h)+40px)] md:h-[calc(100%-var(--nav-h)-190px)]" />
        <header className="pointer-events-none relative grid grid-cols-2 gap-6 px-[var(--gutter)] pt-6 *:pointer-events-auto *:w-fit *:max-w-full [&>:last-child]:justify-self-end">{head('a')}{head('b')}</header>
        <div className="pointer-events-none relative mt-auto flex flex-wrap items-end justify-between gap-x-10 gap-y-4 px-[var(--gutter)] pb-6 *:pointer-events-auto" aria-live="polite">
          {result ? (
            <p>
              <span className="sr-only">{Math.round(result.similarity * 100)}% alike</span>
              <span aria-hidden className="flex items-end gap-4"><span className="display text-[clamp(96px,15vw,240px)] !leading-[0.78]"><Count to={result.similarity * 100} /><span className="ml-[0.12em] text-[0.42em]">%</span></span><span className="title pb-0.5 text-[clamp(18px,1.9vw,28px)]">alike</span></span>
            </p>
          ) : <Kinetic key={b && !error ? 'busy' : 'ask'} text={b && !error ? 'Comparing' : 'What do they share?'} className="display max-w-[9em] text-[clamp(40px,7vw,112px)]" />}
          <div className="flex flex-wrap gap-2">
            {!pb || slots.b.state === 'gone' ? (
              <motion.button className="btn btn-solid btn-lg" {...magnet} onClick={() => setPicking('b')}>Choose a palette to compare</motion.button>
            ) : (
              <>
                <button className="btn btn-lg" onClick={() => set({ a: pb, b: pa })}>Swap sides</button>
                <button className="btn btn-solid btn-lg" disabled={shared.length < 2} onClick={openShared}>Open the shared colours in Studio</button>
              </>
            )}
          </div>
        </div>
      </div>

      {error && <div role="alert" className="flex flex-wrap items-center gap-4 px-[var(--gutter)] py-6 text-[16px]">{error} <button className="btn" onClick={() => setAttempt(attempt + 1)}><Icon name="refresh" /> Try again</button></div>}

      {result && (
        <>
          <div className="grid max-w-[48em] gap-4 px-[var(--gutter)] pb-16 pt-14 text-[clamp(20px,2.1vw,32px)] leading-[1.28] tracking-[-0.015em]">
            {result.summary.map((s) => <p key={s}>{s}</p>)}
            {shared.length < 2 && <p className="text-ink-2">A palette needs two colours, and these share {shared.length ? 'only one' : 'none'}.</p>}
          </div>
          {/* The same order as the helix: what A keeps, what both have, what B keeps. */}
          <div className="grid gap-x-12 gap-y-12 px-[var(--gutter)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)]">
            {only('a')}
            <section className="min-w-0">
              <h2 className="title mb-4 text-[24px]">Shared colours</h2>
              {shared.length ? (
                <ul>
                  {shared.map((s, i) => (
                    <li key={i} className="flex items-center gap-4 border-t border-line py-3">
                      <span className="flex h-11 w-24 shrink-0 sm:w-28" aria-hidden><span className="flex-1" style={{ background: s.from.hex }} /><span className="flex-1" style={{ background: s.to.hex }} /></span>
                      <span className="value">{format.hex(s.from.hex)}<br />{format.hex(s.to.hex)}</span>
                      <span className="ml-auto text-right">{nearness(s.delta_e)}<br /><span className="value text-ink-2">ΔE {s.delta_e.toFixed(1)}</span></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="border-t border-line py-3 text-ink-2">No two colours are close enough to tie.</p>}
            </section>
            {only('b')}
          </div>
        </>
      )}      <Picker open={!!picking} side={picking === 'b' ? 'B' : 'A'} onClose={() => setPicking(null)} onPick={(v) => { set(picking === 'b' ? { a: pa, b: v } : { a: v, b: pb }); setPicking(null) }} />
    </div>
  )
}
