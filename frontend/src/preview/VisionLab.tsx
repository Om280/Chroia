import { motion } from 'framer-motion'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { readableOn } from '@/lib/color'
import { cascade, curve, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import { useStudio } from '@/state/studio'
import { holdLive } from '@/studio/util'
import { Segmented, Slider } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { useRoleStore, type TemplateName } from './roles'
import { Scaled, TEMPLATES, useRoles, VisionFilter } from './Scaled'
import { clashes, DEFICIENCIES, see, type Clash, type Deficiency } from './vision'
import { quiet } from './wave'

const WORDS = { same: 'Look the same', hard: 'Hard to tell apart' } as const

const ms = (s: number) => Math.round(s * 1000)
/** `row` sets when this row joins a change that runs down the list. Choosing a row plays its colours from what they are to what they become. */
function Row({ hexes, names, shown, hits, row = 0, play, quick }: { hexes: string[]; names: string[]; shown: string[]; hits?: Clash[]; row?: number; play?: boolean; quick?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!play || quiet()) return
    const runs = [...ref.current!.children].map((el, i) => el.animate(
      [{ backgroundColor: hexes[i]!, transform: 'scaleY(1)' }, { backgroundColor: hexes[i]!, transform: 'scaleY(.72)', offset: 0.3 }, { backgroundColor: shown[i]!, transform: 'scaleY(1)' }],
      { duration: 620, delay: ms(cascade(i, hexes.length, 0.34)), easing: `cubic-bezier(${curve.surge})`, fill: 'backwards' }))
    return () => runs.forEach((r) => r.cancel())
  }, [play])
  return (
    <span ref={ref} className="flex h-full">
      {shown.map((hex, i) => {
        const n = hits?.filter((h) => h.a === i || h.b === i).length
        return (
          <span key={i} className="tint relative flex min-w-0 flex-1 items-end p-2" style={{ backgroundColor: hex, color: readableOn(hex), transitionDuration: quick ? '140ms' : '520ms', transitionTimingFunction: 'var(--ease-in-out)', transitionDelay: quick ? '0ms' : `${ms(cascade(row, 5, 0.26) + cascade(i, shown.length, 0.2))}ms` }} title={`${names[i]}, ${hexes[i]!.toUpperCase()}${hits ? ` seen as ${hex.toUpperCase()}` : ''}`}>
            {!!n && <span className="flex items-center gap-1 text-[12px] font-[600] leading-none"><svg viewBox="0 0 16 16" width="14" fill="none" stroke="currentColor" strokeWidth="1.600" aria-hidden><circle cx="6" cy="8" r="4.200" /><circle cx="10" cy="8" r="4.200" /></svg>{n}</span>}
          </span>
        )
      })}
    </span>
  )
}

export function VisionLab() {
  const id = useId()
  const colors = useStudio((s) => s.colors)
  const select = useStudio((s) => s.select)
  const template = useRoleStore((s) => s.template)
  const setTemplate = useRoleStore((s) => s.setTemplate)
  const roles = useRoles()
  const [kind, setKind] = useState<Deficiency>('deuteranopia')
  const [severity, setSeverity] = useState(100)
  const s = severity / 100
  // Severity answers the hand at once. Only a new palette runs down the rows.
  const last = useRef(severity)
  const quick = last.current !== severity
  useEffect(() => { last.current = severity })
  const hexes = colors.map((c) => c.hex)
  const names = useMemo(() => namePalette(colors), [colors])
  const all = useMemo(() => Object.fromEntries(DEFICIENCIES.map((d) => [d.id, clashes(colors.map((c) => c.hex), d.id, s)])) as Record<Deficiency, Clash[]>, [colors, s])
  const chosen = DEFICIENCIES.find((d) => d.id === kind)!
  const hits = all[kind]
  const label = (d: (typeof DEFICIENCIES)[number]) => (severity === 100 ? d.name : severity === 0 ? 'Normal vision' : d.partial)

  return (
    <div className="scroll-thin @container h-full overflow-y-auto bg-bg">
      <VisionFilter id={id} kind={kind} severity={s} />
      <div className="grid min-h-full grid-cols-[minmax(0,1fr)] content-start @5xl:content-stretch @5xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="contents @5xl:flex @5xl:min-w-0 @5xl:flex-col">
          <div role="radiogroup" aria-label="Kind of colour vision" className="order-1 flex min-w-0 flex-col border-b border-line">
            <div className="grid grid-cols-[minmax(0,1fr)] @3xl:grid-cols-[210px_minmax(0,1fr)]">
              <div className="px-[var(--gutter)] py-3 font-[560] @3xl:pr-3">Normal vision</div>
              <div className="h-[76px]"><Row hexes={hexes} names={names} shown={hexes} /></div>
            </div>
            {DEFICIENCIES.map((d, i) => {
              const on = d.id === kind
              const n = all[d.id].length
              return (
                <button key={d.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => setKind(d.id)}
                  onKeyDown={(e) => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); const to = (i + step + 4) % 4; setKind(DEFICIENCIES[to]!.id); (e.currentTarget.parentElement!.children[to + 1] as HTMLElement).focus() }}
                  className={`relative isolate grid grid-cols-[minmax(0,1fr)] border-t text-left focus-visible:z-10 @3xl:grid-cols-[210px_minmax(0,1fr)] ${on ? 'border-ink text-invert' : 'border-line hover:bg-sunken'}`}>
                  {on && <motion.span layoutId={`${id}on`} transition={spring.glide} className="absolute inset-0 -z-10 bg-ink" />}
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 px-[var(--gutter)] py-3 @3xl:block @3xl:pr-3">
                    <span className="block font-[560]">{label(d)}</span>
                    <span className={`flex items-center gap-1.5 text-[13px] ${on ? 'opacity-80' : 'text-ink-2'}`}>{n === 0 && <Icon name="check" size={13} />}{n === 0 ? 'All colours distinct' : `${n} ${n === 1 ? 'pair' : 'pairs'} to check`}</span>
                  </span>
                  <span className="h-[64px] @3xl:h-[76px]"><Row hexes={hexes} names={names} shown={hexes.map((h) => see(h, d.id, s))} hits={all[d.id]} row={i + 1} play={on} quick={quick} /></span>
                </button>
              )
            })}
          </div>
          <div className="order-3 flex min-w-0 flex-wrap items-center justify-between gap-3 px-[var(--gutter)] py-3">
            <h3 className="title text-[18px]">In use</h3>
            <Segmented label="Preview" value={template} onChange={setTemplate} options={(Object.keys(TEMPLATES) as TemplateName[]).map((value) => ({ value, label: TEMPLATES[value].label }))} className="max-w-full overflow-x-auto" />
          </div>
          <div className="order-4 grid flex-1 gap-px bg-line @2xl:grid-cols-2">
            {[false, true].map((sim) => (
              <figure key={String(sim)} className="flex min-w-0 flex-col bg-bg">
                <figcaption className="px-[var(--gutter)] pb-2 font-[540] @2xl:px-4">{sim ? label(chosen) : 'Normal vision'}</figcaption>
                <div className="h-[clamp(260px,52cqi,640px)] @2xl:h-auto @2xl:min-h-[420px] @2xl:flex-1" style={sim ? { filter: `url(#${id})` } : undefined}><Scaled template={template} roles={roles} /></div>
              </figure>
            ))}
          </div>
        </div>

        <aside className="order-2 min-w-0 overflow-x-clip border-b border-line bg-surface px-[var(--gutter)] py-5 @5xl:order-none @5xl:border-b-0 @5xl:border-l @5xl:px-5">
          <h2 className="title text-[22px]">{label(chosen)}</h2>
          <p className="mt-1.5 max-w-[52ch] text-ink-2">{chosen.plain}</p>
          <div className="mt-5" onPointerDown={holdLive}><Slider label="Severity" min={0} max={100} step={5} value={severity} onChange={setSeverity} format={(n) => `${n}%`} /></div>
          <h3 className="mt-6 font-[560]">{hits.length ? 'Pairs to check' : 'Nothing to fix'}</h3>
          {hits.length === 0 ? <p className="mt-1.5 text-ink-2">Every pair of colours in this palette stays apart by lightness or hue.</p> : (
            <>
              <p className="mt-1.5 text-ink-2">Give these different lightness, or a label, pattern or icon as well as the colour.</p>
              <ul className="mt-3">
                {hits.map((h, i) => (
                  <motion.li key={`${kind}${h.a}-${h.b}`} initial={{ x: 120, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ ...spring.glide, delay: cascade(i, hits.length, 0.28) }} className="border-t border-line">
                    <button type="button" className="flex w-full items-center gap-3 py-3 text-left hover:bg-sunken" title="Select this colour in the palette" onClick={() => select(colors[h.a]!.id)}>
                      <span className="grid h-11 w-11 shrink-0 grid-cols-2 grid-rows-2" aria-hidden>{[hexes[h.a]!, hexes[h.b]!, see(hexes[h.a]!, kind, s), see(hexes[h.b]!, kind, s)].map((c, i) => <span key={i} className="tint" style={{ background: c }} />)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-[540] leading-snug">{names[h.a]} and {names[h.b]}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-2"><svg viewBox="0 0 16 16" width="14" fill={h.level === 'same' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.500" aria-hidden><circle cx="6" cy="8" r="4.200" /><circle cx="10" cy="8" r="4.200" /></svg>{h.before < 0.08 ? 'Close in normal vision too' : WORDS[h.level]}</span>
                      </span>
                      <span className="value shrink-0 text-right">{h.before.toFixed(2)}<br />to {h.after.toFixed(2)}</span>
                    </button>
                  </motion.li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line pt-3 text-[13px] text-ink-2">Numbers are OKLab distance, normal vision first. Under 0.08 is hard to tell apart, under 0.04 looks the same.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
