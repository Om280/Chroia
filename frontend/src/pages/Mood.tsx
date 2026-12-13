import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { Pigment } from '@/gl/Pigment'
import { ApiError, api, getSession } from '@/lib/api'
import { contrast, readableOn } from '@/lib/color'
import type { Color, Source, VibePreset } from '@/lib/types'
import { Arrival } from '@/mood/Arrival'
import { Presets } from '@/mood/Presets'
import { doubt, Reading } from '@/mood/Reading'
import { useMood } from '@/mood/store'
import { Takes } from '@/mood/Takes'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'

const MAX = 600
const LISTEN_MS = 650
/** The paint calms towards whichever of its colours carries words best. */
function ground(colors: { hex: string }[]) {
  const score = (hex: string) => contrast(hex, readableOn(hex))
  return colors.map((c) => c.hex).sort((a, b) => score(b) - score(a))[0] ?? '#141414'
}
const size = (n: number) => (n > 170 ? 'text-[clamp(22px,2.9vw,44px)]' : n > 70 ? 'text-[clamp(30px,4.6vw,74px)]' : 'text-[clamp(42px,7.6vw,128px)]')
const said = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.')
const calmly = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The message sits below a full-height form, so bring it into view. */
const uncover = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })

export default function Mood() {
  const asked = useSearchParams()[0].get('text')?.trim().slice(0, MAX) ?? ''
  const { key } = useLocation()
  const { text, source } = useMood()
  const studio = useStudio((s) => s.colors)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null)
  const [hover, setHover] = useState<VibePreset | null>(null)
  const [preset, setPreset] = useState<VibePreset | null>(null)
  const [heard, setHeard] = useState<Source | null>(null)
  const [llm, setLlm] = useState<{ available: boolean; on: boolean }>({ available: false, on: false })
  const field = useRef<HTMLTextAreaElement>(null)
  const results = useRef<HTMLHeadingElement>(null)
  const run = useRef(0)
  const roll = useRef(0)
  const [surprise, setSurprise] = useState<{ id: number; text: string; own: string; moving: boolean } | null>(null)
  const submitted = useRef(source ? text.trim() : '')

  /** Typing, a starting point or composing: a surprise still on its way must not land on top of it. */
  const settle = () => {
    roll.current++
    setSurprise((s) => s && { ...s, moving: false })
  }
  const astonish = async () => {
    const id = ++roll.current
    setError(null)
    try {
      const next = (await api.surprise()).text
      if (id !== roll.current) return
      const now = useMood.getState().text
      setSurprise((s) => ({ id, text: next, own: s?.text === now ? s.own : now, moving: !calmly() }))
      useMood.setState({ text: next })
      if (field.current) field.current.scrollTop = 0
    } catch (e) {
      if (id === roll.current) setError({ message: said(e), retry: () => void astonish() })
    }
  }

  const compose = async (words: string) => {
    const t = words.trim()
    if (t.length < 3) return
    settle()
    const id = ++run.current
    submitted.current = t
    setBusy(true)
    setHeard(null)
    setError(null)
    try {
      const next = await api.vibe({ text: t, ...(llm.on && { use_llm: true }) })
      if (id !== run.current) return
      useMood.setState({ source: next })
      setHeard(null)
      requestAnimationFrame(() => {
        results.current?.focus({ preventScroll: true })
        results.current?.scrollIntoView({ block: 'start', behavior: calmly() ? 'auto' : 'smooth' })
      })
    } catch (e) {
      if (id === run.current) setError({ message: said(e), retry: () => void compose(useMood.getState().text) })
    } finally {
      if (id === run.current) setBusy(false)
    }
  }

  useEffect(() => { getSession().then((s) => setLlm({ available: s.llm_available, on: false }), () => {}) }, [])
  useEffect(() => {
    // Marking the visit first keeps StrictMode and the way back from the Studio from composing twice.
    if (!asked || useMood.getState().visit === key) return
    useMood.setState({ text: asked, visit: key })
    void compose(asked)
  }, [asked, key]) // eslint-disable-line react-hooks/exhaustive-deps

  // While someone writes, the paint already answers. Quiet: it fails silently and never reaches the results or the history.
  const words = text.trim()
  useEffect(() => {
    if (words.length < 3 || words === submitted.current || words === preset?.text) return setHeard(null)
    let live = true
    const wanted = () => live && words !== submitted.current
    const t = setTimeout(() => {
      if (wanted()) void api.vibe({ text: words, preview: true }).then((s) => { if (wanted() && s.brief?.matched.length) setHeard(s) }, () => {})
    }, LISTEN_MS)
    return () => { live = false; clearTimeout(t) }
  }, [words, preset])

  const picked = hover ?? (preset?.text === text ? preset : null)
  const paint = useMemo<Pick<Color, 'hex' | 'weight'>[]>(
    () => picked?.preview.map((hex, i, l) => ({ hex, weight: l.length - i })) ?? (heard ?? source)?.takes[0]?.colors ?? studio,
    [picked, heard, source, studio],
  )
  const base = ground(paint)
  const ink = readableOn(base)
  const warning = source?.brief && doubt(source.brief)
  const left = MAX - words.length
  const type = `display tint px-[var(--gutter)] py-5 !leading-[1] md:max-w-[82vw] ${size(words.length)}`

  return (
    <div>
      <h1 className="sr-only">Describe a mood</h1>
      <form className="relative flex h-dvh min-h-[620px] flex-col overflow-hidden pt-[var(--nav-h)] text-ink" style={{ '--bg': base, '--ink': ink, '--ink-2': ink, '--ink-3': ink, '--line': ink, '--line-strong': ink, '--invert': base } as CSSProperties}
        onSubmit={(e) => { e.preventDefault(); if (!busy) void compose(text) }}>
        <Pigment colors={paint} ground={base} calm={busy ? 0.55 : 1} speed={busy ? 7 : 1} className="absolute inset-0 size-full" />
        {/* On narrow screens the words reach the side where the paint is liveliest. */}
        <div className="tint absolute inset-0 opacity-55 md:hidden" style={{ background: base }} aria-hidden />
        <div className="relative flex min-h-0 flex-1 flex-col">
          <label htmlFor="mood" className="px-[var(--gutter)] pt-7 text-[16px] font-[500]">Describe an atmosphere. A place, a season, a light, a feeling.</label>
          <div className="relative min-h-0 flex-1">
          <textarea
            id="mood" ref={field} value={text} maxLength={MAX} spellCheck={false} aria-describedby="mood-help" autoFocus={!asked && !source}
            placeholder="Wet slate and lamplight after the last train"
            onChange={(e) => { settle(); useMood.setState({ text: e.target.value }) }}
            onKeyDown={(e) => {
              if (!(e.ctrlKey || e.metaKey)) return
              if (e.key === 'Enter') { e.preventDefault(); if (!busy) void compose(text) }
              // The browser forgets its undo history when a script writes the field, so undo brings back the person's own words.
              if (e.key === 'z' && !e.shiftKey && surprise?.text === text) { e.preventDefault(); settle(); useMood.setState({ text: surprise.own }) }
            }}
            style={surprise?.moving ? { WebkitTextFillColor: 'transparent' } : undefined}
            className={`${type} block size-full resize-none bg-transparent outline-none [scrollbar-width:none] placeholder:text-ink placeholder:opacity-70`}
          />
          {surprise?.moving && <Arrival key={surprise.id} text={surprise.text} className={type} onDone={() => setSurprise((s) => s && { ...s, moving: false })} />}
          </div>
          <p role="status" className="sr-only">{surprise?.text === text && text}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-[var(--gutter)] pb-5 sm:gap-x-6">
            <button className="btn btn-solid btn-lg tint max-sm:!px-4" disabled={busy || words.length < 3}>{busy ? 'Composing' : source ? 'Compose again' : 'Compose five palettes'}</button>
            <button type="button" className="btn btn-lg tint max-sm:!px-4" onClick={() => void astonish()}>Surprise me</button>
            {llm.available && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-[540]"><input type="checkbox" role="switch" className="size-4 accent-[var(--ink)]" checked={llm.on} onChange={(e) => setLlm({ ...llm, on: e.target.checked })} /> Read it with a language model</label>
            )}
            <p id="mood-help" className="min-w-0 flex-1 truncate max-sm:basis-full font-[500]">{left < 100 ? `${left} characters left` : heard?.brief ? `Understood so far: ${heard.brief.matched.map((m) => m.term).join(', ')}` : <span className="hidden md:inline">Ctrl or Cmd and Enter also works</span>}</p>
          </div>
        </div>
        <div className="relative">
          <Presets chosen={preset?.text === text ? preset.id : undefined} onPreview={setHover} onChoose={(p) => {
            settle()
            setPreset(p)
            useMood.setState({ text: p.text })
            field.current?.focus({ preventScroll: true })
          }} />
        </div>
      </form>

      <div data-nav-solid>
        {error && (
          <div role="alert" ref={uncover} className="flex flex-wrap items-center gap-4 px-[var(--gutter)] py-5">
            <p className="text-[16px]">{error.message}</p>
            <button className="btn" onClick={error.retry}><Icon name="refresh" /> Try again</button>
          </div>
        )}
        {busy && <p role="status" className="sr-only">Composing five palettes</p>}
        {source && (
          <div aria-busy={busy}>
            <div className="px-[var(--gutter)] pb-6 pt-10">
              <h2 ref={results} tabIndex={-1} className="title scroll-mt-20 text-[clamp(28px,3.4vw,52px)] outline-none [overflow-wrap:anywhere]">{source.title}</h2>
              {warning && <p className="mt-3 max-w-[64ch] text-[16px] text-ink-2">{warning}</p>}
            </div>
            <Takes source={source} />
            {source.brief && <Reading brief={source.brief} />}
          </div>
        )}
      </div>
    </div>
  )
}
