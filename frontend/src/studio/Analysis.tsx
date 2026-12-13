import { motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { contrast, hexToOklch } from '@/lib/color'
import { spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import type { Report } from '@/lib/types'
import { useStudio, type StudioColor } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { toast } from '@/ui/toast'
import { Num } from './Num'
import { Retry } from './Retry'
import { plain, useRemote } from './util'
import { sendWave, useFollow } from './wave'

const pct = (v: number) => `${Math.round(v * 100)}%`
const Part = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="border-t border-line py-5 first:border-0 first:pt-1">
    <h3 className="mb-3 flex items-baseline justify-between gap-3"><span className="title text-[17px]">{title}</span>{aside && <span className="text-[13px] text-ink-2">{aside}</span>}</h3>
    {children}
  </section>
)

/** Contrast, wheel and lightness are worked out here, so they stay live offline. Fit, balance and advice come from the engine. */
export function Analysis() {
  const colors = useStudio((s) => s.colors)
  const names = useMemo(() => namePalette(colors), [colors])
  const key = colors.map((c) => `${c.hex}${c.weight.toFixed(3)}`).join()
  const { data, error, loading, retry } = useRemote(key, (signal) => api.report(plain(colors), signal))
  // An answer for a palette with another number of colours would point at the wrong ones.
  const report = data && data.colors.length === colors.length ? data : null
  const close = report?.pairs.filter((p) => p.delta_e < 12).sort((a, b) => a.delta_e - b.delta_e) ?? []
  const fresh = !!report && report.colors.every((c, i) => c.hex === colors[i]!.hex)

  return (
    <div aria-busy={loading} className={`transition-opacity ${loading && report ? 'opacity-70' : ''}`}>
      {error && <div className="mb-5"><Retry message={error} onRetry={retry} /></div>}
      {report && report.suggestions.length > 0 && (
        <Part title="Suggestions">
          <ul className="space-y-4">{report.suggestions.map((s, i) => <Suggestion key={`${s.kind}${s.index}${i}`} s={s} color={colors[s.index]} fresh={fresh} />)}</ul>
        </Part>
      )}
      <Part title="Harmony" aside={report && (report.harmony.scheme === 'neutral' ? 'Neutral palette' : <>{label(report.harmony.scheme)}, <Num value={report.harmony.score} format={pct} /> fit</>)}>
        <Wheel colors={colors} names={names} anchors={report?.harmony.anchors ?? []} />
        {report && report.harmony.scheme !== 'neutral' && <p className="mt-2 text-[13px] text-ink-2">Dashed lines mark the ideal hues. Yours sit {report.harmony.deviation.toFixed(0)}° away on average.</p>}
      </Part>
      {report && (
        <Part title="Balance" aside={<Num value={report.balance} format={pct} />}>
          <dl className="space-y-2.5">
            {Object.entries(report.balance_parts).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[124px_1fr_36px] items-center gap-2">
                <dt className="text-ink-2">{label(k)}</dt>
                <dd className="h-1 bg-line"><motion.span className="block h-full origin-left bg-ink" initial={{ scaleX: 0 }} animate={{ scaleX: v }} transition={spring.glide} /></dd>
                <dd className="value text-right"><Num value={v} format={pct} /></dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
      {report && (
        <Part title="Temperature" aside={report.temperature > 0.12 ? 'Warm' : report.temperature < -0.12 ? 'Cool' : 'Neutral'}>
          <div className="relative h-5 border-b border-line-strong">
            <span className="absolute bottom-0 left-1/2 h-2 w-px bg-line-strong" />
            {report.colors.map((c, i) => <span key={i} title={names[i]} className="tint absolute bottom-0 h-3.5 w-1.5 -translate-x-1/2" style={{ left: `${50 + c.temperature * 48}%`, background: c.hex }} />)}
            <motion.span initial={false} animate={{ x: `${report.temperature * 48}%` }} transition={spring.glide} className="absolute inset-x-0 -bottom-[7px] h-[7px]"><span className="absolute left-1/2 size-0 -translate-x-1/2 border-x-[5px] border-b-[7px] border-x-transparent border-b-ink" /></motion.span>
          </div>
          <div className="mt-2 flex justify-between text-[13px] text-ink-2"><span>Cool</span><span>Warm</span></div>
        </Part>
      )}
      <Lightness colors={colors} names={names} />
      <Matrix colors={colors} names={names} />
      {close.length > 0 && (
        <Part title="Close pairs" aside="Under ΔE 5 reads as one colour">
          <ul className="space-y-2">
            {close.slice(0, 6).map((p) => (
              <li key={`${p.a}-${p.b}`} className="flex items-center gap-3">
                <span className="flex h-7 w-14 shrink-0"><i className="tint flex-1" style={{ background: colors[p.a]!.hex }} /><i className="tint flex-1" style={{ background: colors[p.b]!.hex }} /></span>
                <span className="min-w-0 flex-1 truncate">{names[p.a]} and {names[p.b]}</span>
                <span className="value">ΔE {p.delta_e.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {report && report.why.length > 0 && (
        <Part title="Why it works">
          <dl className="space-y-3">{report.why.map((w) => <div key={w.title}><dt className="font-[560]">{w.title}</dt><dd className="text-ink-2">{w.body}</dd></div>)}</dl>
        </Part>
      )}
    </div>
  )
}
const label = (k: string) => { const s = k.replaceAll('_', ' '); return s === 'split' ? 'Split complementary' : s[0]!.toUpperCase() + s.slice(1) }

function Suggestion({ s, color, fresh }: { s: Report['suggestions'][number]; color?: StudioColor; fresh: boolean }) {
  const show = (v: number) => (s.unit === 'contrast' ? `${v.toFixed(1)}:1` : s.unit === 'delta_e' ? `ΔE ${v.toFixed(1)}` : pct(v))
  return (
    <li>
      <div className="flex h-11"><i className="tint flex-1" style={{ background: s.from }} /><i className="tint flex-1" style={{ background: s.to }} /></div>
      <p className="mt-2 text-ink-2">{s.reason}</p>
      <div className="mt-2 flex items-center justify-between">
        <span className="value flex items-center gap-2">{show(s.before)} <Icon name="arrow" size={12} /> {show(s.after)}</span>
        <button className="btn !h-8" disabled={!fresh || !color || color.locked} title={color?.locked ? 'This colour is locked' : undefined}
          onClick={(e) => { sendWave(true, e.currentTarget); useStudio.getState().update(color!.id, { hex: s.to }); toast('Suggestion applied', { action: { label: 'Undo', run: () => useStudio.getState().undo() } }) }}>{color?.locked ? 'Locked' : 'Apply'}</button>
      </div>
    </li>
  )
}

const R = 100
const spot = (hue: number, radius: number) => [R + Math.cos((hue * Math.PI) / 180) * radius, R - Math.sin((hue * Math.PI) / 180) * radius] as const
function Wheel({ colors, names, anchors }: { colors: StudioColor[]; names: string[]; anchors: number[] }) {
  return (
    <svg viewBox="-6 -6 212 212" className="mx-auto block w-full max-w-[260px]" role="img" aria-label={`Hue wheel: ${colors.map((c, i) => `${names[i]} at ${Math.round(hexToOklch(c.hex)[2])} degrees`).join(', ')}`}>
      <g fill="none" style={{ stroke: 'var(--line)' }}>
        {[1, 2 / 3, 1 / 3].map((k) => <circle key={k} cx={R} cy={R} r={R * k} />)}
        {Array.from({ length: 12 }, (_, i) => { const [a, b] = [spot(i * 30, 96), spot(i * 30, 100)]; return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} style={{ stroke: 'var(--line-strong)' }} /> })}
      </g>
      {anchors.map((a, i) => <Anchor key={i} angle={a} />)}
      {colors.map((c) => <Point key={c.id} hex={c.hex} size={6 + c.weight * 12} />)}
    </svg>
  )
}
/** An angle that swings the short way round, with weight. */
function useSwing(angle: number) {
  const v = useMotionValue(angle)
  const turns = useRef(angle)
  const to = turns.current + ((((angle - turns.current) % 360) + 540) % 360) - 180
  useEffect(() => { turns.current = to }, [to])
  useFollow(v, to, spring.heavy)
  return v
}
function Anchor({ angle }: { angle: number }) {
  const a = useSwing(angle)
  const x = useTransform(a, (v) => spot(v, R)[0])
  const y = useTransform(a, (v) => spot(v, R)[1])
  return <motion.line x1={R} y1={R} x2={x} y2={y} strokeDasharray="3 3" style={{ stroke: 'var(--ink-3)' }} />
}
function Point({ hex, size }: { hex: string; size: number }) {
  const [, chroma, hue] = hexToOklch(hex)
  const a = useSwing(hue)
  const reach = Math.min(1, chroma / 0.3) * (R - 6)
  const d = useMotionValue(reach)
  useFollow(d, reach, spring.heavy)
  const x = useTransform([a, d], ([h, r]: number[]) => spot(h!, r!)[0])
  const y = useTransform([a, d], ([h, r]: number[]) => spot(h!, r!)[1])
  return <g><motion.line x1={R} y1={R} x2={x} y2={y} style={{ stroke: 'var(--ink)' }} strokeOpacity={0.35} /><motion.circle className="tint" cx={x} cy={y} r={size} style={{ fill: hex, stroke: 'var(--surface)', strokeWidth: 2 }} /></g>
}

function Lightness({ colors, names }: { colors: StudioColor[]; names: string[] }) {
  const steps = colors.map((c, i) => ({ c, name: names[i]!, l: hexToOklch(c.hex)[0] })).sort((a, b) => a.l - b.l)
  return (
    <Part title="Lightness" aside={<>Spans <Num value={(steps.at(-1)!.l - steps[0]!.l) * 100} format={(v) => v.toFixed(0)} /> points</>}>
      <div className="relative h-9 border-b border-line-strong">
        {steps.map(({ c, name, l }) => <span key={c.id} title={`${name}, ${Math.round(l * 100)}%`} className="tint absolute bottom-0 h-7 w-3 -translate-x-1/2 shadow-[0_0_0_1px_var(--bg)]" style={{ left: `${2 + l * 96}%`, background: c.hex }} />)}
      </div>
      <div className="value mt-1.5 flex justify-between text-ink-2"><span>0</span><span>50</span><span>100</span></div>
    </Part>
  )
}

const grade = (r: number) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'Large' : 'Fails')
function Matrix({ colors, names }: { colors: StudioColor[]; names: string[] }) {
  const chip = (c: StudioColor) => <span className="tint mx-auto block h-5 w-full min-w-5" style={{ background: c.hex }} />
  return (
    <Part title="Contrast" aside="WCAG 2">
      <div className="scroll-thin -mx-4 overflow-x-auto px-4">
        <table className="w-full table-fixed border-collapse" style={{ minWidth: 28 + colors.length * 46 }}>
          <caption className="sr-only">Contrast ratio between every two colours</caption>
          <thead><tr><td className="w-7" />{colors.slice(0, -1).map((c, i) => <th key={c.id} scope="col" className="px-px pb-1" title={names[i]}><span className="sr-only">{names[i]}</span>{chip(c)}</th>)}</tr></thead>
          <tbody>
            {colors.slice(1).map((row, k) => (
              <tr key={row.id} className="border-t border-line">
                <th scope="row" className="py-1 pr-2" title={names[k + 1]}><span className="sr-only">{names[k + 1]}</span>{chip(row)}</th>
                {colors.slice(0, -1).map((col, i) => {
                  if (i > k) return <td key={col.id} />
                  const r = contrast(row.hex, col.hex)
                  const g = grade(r)
                  return (
                    <td key={col.id} title={`${names[k + 1]} on ${names[i]}: ${r.toFixed(2)}:1`} className={`py-1.5 text-center leading-tight ${g === 'Fails' ? 'text-ink-3' : 'text-ink'}`}>
                      <Num className="value block" value={r} format={(v) => (Math.floor(v * 10 + 1e-6) / 10).toFixed(1)} />
                      <span className={`text-[11px] ${r >= 4.5 ? 'font-[640]' : ''}`}>{g}</span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-ink-2">AAA is 7:1 and AA is 4.5:1 for body text. Large is 3:1: enough for text from 24px, or 19px bold, and for icons.</p>
    </Part>
  )
}
