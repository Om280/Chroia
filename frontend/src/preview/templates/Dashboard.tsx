import { AnimatePresence, motion } from 'framer-motion'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cascade, curve, spring } from '@/lib/motion'
import type { Roles } from '../roles'
import { Draw, mx, Pv, Roll, v } from './kit'

/* Deterministic readings: the same glasshouse every time, so only the colours change. */
const noise = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5 }
const HOUSES = [
  { name: 'House A', crop: 'Tomatoes', base: 21.6, swing: 4.2, kg: 412 },
  { name: 'House B', crop: 'Cucumbers', base: 23.4, swing: 3.1, kg: 356 },
  { name: 'House C', crop: 'Strawberries', base: 15.2, swing: 3.8, kg: 148 },
  { name: 'House D', crop: 'Basil', base: 18.6, swing: 2.2, kg: 64 },
] as const
const COLOR = [v('s1'), v('s2'), v('s3'), v('s4')]
const DAYS = ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']
type Range = 'day' | 'week'
const climate = (range: Range) =>
  HOUSES.map((h, k) =>
    Array.from({ length: range === 'day' ? 49 : 57 }, (_, i) => {
      const t = range === 'day' ? i / 2 : i * 3
      const sun = Math.max(0, Math.sin((((t % 24) - 5.5) / 15.5) * Math.PI)) * ((t % 24) > 5.5 && (t % 24) < 21 ? 1 : 0)
      const day = range === 'week' ? 0.72 + noise(Math.floor(t / 24), 9) * 0.6 : 1
      return +(h.base - 1.6 + sun * h.swing * day + noise(i, k) * 0.55).toFixed(1)
    }),
  )
const label = (range: Range, i: number) => (range === 'day' ? `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}` : `${DAYS[Math.min(6, Math.floor(i / 8))]} ${String((i % 8) * 3).padStart(2, '0')}:00`)
const WEEKS = ['25 Mar', '1 Apr', '8 Apr', '15 Apr', '22 Apr', '29 Apr', '6 May', '13 May']
const HARVEST = WEEKS.map((_, w) => HOUSES.map((h, k) => Math.round(h.kg * (0.56 + w * 0.058 + noise(w, k + 20) * 0.22) * 6)))
const HEATING = Array.from({ length: 24 }, (_, h) => Math.round(34 + 46 * Math.exp(-(((h - 5.5) / 3) ** 2)) + 30 * Math.exp(-(((h - 22) / 3.2) ** 2)) + noise(h, 41) * 7))
const YESTERDAY = HEATING.map((x, h) => Math.round(x * 1.13 + 5 + noise(h, 55) * 9))
const BAYS = Array.from({ length: 8 }, (_, r) => Array.from({ length: 14 }, (_, b) => Math.round(66 + 13 * Math.exp(-(((b - 10) / 3) ** 2) - ((r - 2) / 1.7) ** 2) - 9 * Math.exp(-(((b - 3) / 2.4) ** 2) - ((r - 6) / 1.6) ** 2) + noise(r * 14 + b, 3) * 6)))
const JOBS = [
  { job: 'Bleed the mist line', bay: 'B 2-11', who: 'Imani Osei', due: '14:45', state: 'Late' },
  { job: 'Move bumblebee hives', bay: 'A 4-03', who: 'Tomasz Reid', due: '15:00', state: 'Started' },
  { job: 'Pick second flush', bay: 'C 1-06', who: 'Hannah Lund', due: '15:30', state: 'Started' },
  { job: 'Check whitefly traps', bay: 'A 2-09', who: 'Imani Osei', due: '16:00', state: 'Planned' },
  { job: 'Cut and crate basil', bay: 'D 3-12', who: 'Yusuf Arden', due: '16:15', state: 'Planned' },
  { job: 'Draw shade on north bays', bay: 'C 4-14', who: 'Tomasz Reid', due: '17:00', state: 'Planned' },
]

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, set] = useState(560)
  useLayoutEffect(() => {
    const el = ref.current!
    if (el.clientWidth) set(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(() => el.clientWidth && set(el.clientWidth))
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return [ref, w] as const
}

interface Scale { w: number; h: number; x: (i: number) => number; y: (v: number) => number; at: number | null }
const M = { top: 12, right: 12, bottom: 26, left: 40 }
/** Axes, crosshair, keyboard and tooltip shared by the time charts. */
function Plot({ n, height, min, max, ticks, unit, xTicks, title, tip, band, children }: {
  n: number; height: number; min: number; max: number; ticks: number[]; unit: string; xTicks: [number, string][]; title: string
  tip: (i: number) => ReactNode; band?: boolean; children: (s: Scale) => ReactNode
}) {
  const [ref, w] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const pw = w - M.left - M.right
  const x = (i: number) => M.left + (band ? ((i + 0.5) / n) * pw : (i / (n - 1)) * pw)
  const y = (val: number) => M.top + (1 - (val - min) / (max - min)) * (height - M.top - M.bottom)
  const every = Math.ceil((xTicks.length * 52) / pw)
  return (
    <div ref={ref} className="relative">
      <svg width={w} height={height} tabIndex={0} role="img" aria-label={`${title}. Use the arrow keys to read values.`} className="block touch-pan-y"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const p = ((e.clientX - r.left) / r.width) * w - M.left
          setAt(Math.max(0, Math.min(n - 1, band ? Math.floor((p / pw) * n) : Math.round((p / pw) * (n - 1)))))
        }}
        onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(n - 1, (at ?? (d > 0 ? -1 : n)) + d))) } else if (e.key === 'Escape') setAt(null) }}
      >
        {ticks.map((t) => (
          <g key={t}><path d={`M${M.left} ${Math.round(y(t)) + 0.5}H${w - M.right}`} stroke={v('border')} /><text x={M.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={v('muted')}>{t.toLocaleString('en-GB')}</text></g>
        ))}
        <text x={M.left - 8} y={height - 7} textAnchor="end" fontSize="11" fill={v('muted')}>{unit}</text>
        {xTicks.map(([i, t], k) => k % every === 0 && <text key={i} x={x(i)} y={height - 7} textAnchor={band ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="11" fill={v('muted')}>{t}</text>)}
        {at !== null && <motion.g initial={{ x: x(at) }} animate={{ x: x(at) }} transition={spring.snap}>{band ? <rect x={-pw / n / 2} y={M.top} width={pw / n} height={height - M.top - M.bottom} fill={v('text')} opacity=".06" /> : <path d={`M0 ${M.top}V${height - M.bottom}`} stroke={v('muted')} />}</motion.g>}
        {children({ w, h: height, x, y, at })}
      </svg>
      <AnimatePresence>{at !== null && <Tip key="tip" x={x(at)} w={w}>{tip(at)}</Tip>}</AnimatePresence>
    </div>
  )
}
/** Chases the reading on a stiff spring, and swings to the other side of it past the middle. */
const Tip = ({ x, y = 6, w, children }: { x: number; y?: number; w: number; children: ReactNode }) => (
  <motion.div role="status" className="pointer-events-none absolute left-0 top-0 z-10 w-max" initial={{ x, y }} animate={{ x, y }} exit={{ opacity: 0, transition: { duration: 0.1, ease: curve.launch } }} transition={spring.snap}>
    <motion.div className="min-w-[150px] bg-(--p-text) px-3 py-2 text-[12px] leading-[1.6] text-(--p-bg)" initial={{ x: x > w / 2 ? 'calc(-100% - 12px)' : 'calc(0% + 12px)', scale: 0.86 }} animate={{ x: x > w / 2 ? 'calc(-100% - 12px)' : 'calc(0% + 12px)', scale: 1 }} transition={spring.snap}>{children}</motion.div>
  </motion.div>
)
/** The dot on a line. It follows the reading with the same spring as the crosshair. */
const Dot = ({ x, y, color, delay = 0 }: { x: number; y: number; color: string; delay?: number }) => (
  <motion.g initial={{ x, y }} animate={{ x, y }} transition={spring.snap}><motion.circle r="4.500" fill={color} stroke={v('surface')} strokeWidth="2" initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ ...spring.snap, damping: 15, delay }} /></motion.g>
)
const TipRow = ({ color, name, value }: { color?: string; name: string; value: string }) => <div className="flex items-center gap-2 whitespace-nowrap">{color && <span className="h-2.5 w-2.5 shadow-[0_0_0_1px_var(--p-bg)]" style={{ background: color }} />}<span className="flex-1 pr-3">{name}</span><b className="font-[650]">{value}</b></div>

function Panel({ title, note, table, children, className = '' }: { title: string; note?: ReactNode; table?: { head: string[]; rows: (string | number)[][] }; children: ReactNode; className?: string }) {
  const [asTable, setAsTable] = useState(false)
  return (
    <div className={`min-w-0 bg-(--p-surface) p-4 @3xl:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[16px] font-[680] tracking-[-0.01em]">{title}</h3>
        {note && <div className="text-[13px] text-(--p-muted)">{note}</div>}
        {table && <button type="button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)} className="ml-auto min-h-6 text-[13px] text-(--p-muted) underline underline-offset-4 hover:text-(--p-text)">{asTable ? 'Show chart' : 'Show table'}</button>}
      </div>
      {asTable && table ? (
        <div className="max-h-[232px] overflow-auto [scrollbar-width:thin]" tabIndex={0}><table className="w-full text-[13px]"><thead><tr>{table.head.map((h, i) => <th key={h} className={`sticky top-0 bg-(--p-surface) py-1.5 font-[600] ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-(--p-border)">{r.map((c, j) => <td key={j} className={`py-1.5 ${j ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : children}
    </div>
  )
}

function Climate({ range, shown }: { range: Range; shown: boolean[] }) {
  const data = climate(range)
  const n = data[0]!.length
  const now = range === 'day' ? 28 : n - 1
  const id = useId()
  return (
    <Panel title="Air temperature" note={`${range === 'day' ? 'every half hour' : 'every three hours'}, °C`} table={{ head: [range === 'day' ? 'Time' : 'Reading', ...HOUSES.map((h) => h.name)], rows: Array.from({ length: now + 1 }, (_, i) => [label(range, i), ...data.map((d) => d[i]!.toFixed(1))]) }}>
      <Plot n={n} height={296} min={10} max={30} ticks={[10, 15, 20, 25, 30]} unit="°C" title="Air temperature by house"
        xTicks={range === 'day' ? [0, 8, 16, 24, 32, 40, 48].map((i) => [i, i === 48 ? '24:00' : label('day', i)]) : DAYS.map((d, i) => [i * 8, d])}
        tip={(i) => <><div className="opacity-80">{label(range, i)}{i > now ? ', forecast' : ''}</div>{HOUSES.map((h, k) => shown[k] && <TipRow key={h.name} color={COLOR[k]} name={h.crop} value={`${data[k]![i]!.toFixed(1)}°`} />)}<TipRow name="Vents open at" value="27.0°" /></>}>
        {({ x, y, at, w }) => (
          <>
            <path d={`M${M.left} ${y(27)}H${w - M.right}`} stroke={v('muted')} strokeWidth="1.500" strokeDasharray="6 4" />
            <text x={M.left + 6} y={y(27) - 6} fontSize="11" fill={v('muted')}>Vents open at 27</text>
            {range === 'day' && <><path d={`M${x(now)} ${M.top}V${296 - M.bottom}`} stroke={v('border')} /><rect x={x(now)} y={M.top} width={x(n - 1) - x(now)} height={296 - M.top - M.bottom} fill={v('text')} opacity=".035" /><text x={x(now) + 6} y={296 - M.bottom - 8} fontSize="11" fill={v('muted')}>Forecast</text></>}
            <clipPath id={id}><motion.rect key={range} x={x(now)} y="0" width={x(n - 1) - x(now) + 8} height="296" style={{ originX: 0 }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...spring.heavy, delay: 0.85 }} /></clipPath>
            <AnimatePresence>
              {data.map((d, k) => shown[k] && (
                <g key={`${range}${k}`} fill="none" stroke={COLOR[k]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
                  <Draw delay={cascade(k, 4, 0.22)} exit={{ pathLength: 0, transition: { duration: 0.3, ease: curve.launch } }} d={d.slice(0, now + 1).map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(t).toFixed(1)}`).join('')} />
                  {now < n - 1 && <path clipPath={`url(#${id})`} d={d.slice(now).map((t, i) => `${i ? 'L' : 'M'}${x(i + now).toFixed(1)} ${y(t).toFixed(1)}`).join('')} strokeDasharray="1 5" />}
                  <Dot x={x(at ?? now)} y={y(d[at ?? now]!)} color={COLOR[k]!} delay={0.8 + cascade(k, 4, 0.22)} />
                </g>
              ))}
            </AnimatePresence>
          </>
        )}
      </Plot>
    </Panel>
  )
}

function Harvest({ shown }: { shown: boolean[] }) {
  return (
    <Panel title="Harvest by week" note="kg picked" table={{ head: ['Week of', ...HOUSES.map((h) => h.crop)], rows: HARVEST.map((r, i) => [WEEKS[i]!, ...r.map((x) => x.toLocaleString('en-GB'))]) }}>
      <Plot band n={8} height={274} min={0} max={8000} ticks={[0, 2000, 4000, 6000, 8000]} unit="kg" title="Harvest by week and crop" xTicks={WEEKS.map((w, i) => [i, w])}
        tip={(i) => <><div className="opacity-80">Week of {WEEKS[i]}</div>{HOUSES.map((h, k) => shown[k] && <TipRow key={k} color={COLOR[k]} name={h.crop} value={HARVEST[i]![k]!.toLocaleString('en-GB')} />)}<TipRow name="Total" value={HARVEST[i]!.reduce((a, b, k) => a + (shown[k] ? b : 0), 0).toLocaleString('en-GB')} /></>}>
        {({ x, y }) => HARVEST.map((r, i) => {
          let sum = 0
          const top = shown.lastIndexOf(true)
          return (
            <motion.g key={i} style={{ originY: 1 }} initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true, amount: 0 }} transition={{ ...spring.heavy, delay: cascade(i, 8, 0.36) }}>{r.map((kg, k) => {
              const y0 = y(sum) - (sum ? 2 : 0)
              if (shown[k]) sum += kg
              const h = shown[k] ? Math.max(y0 - y(sum), 1.500) : 0
              const r_ = k === top ? Math.min(4, h) : 0
              // Same commands every time, so a hidden crop can fold away and the rest drop down onto it.
              const d = `M${x(i) - 11} ${y0}v${-(h - r_)}q0 ${-r_} ${r_} ${-r_}h${22 - 2 * r_}q${r_} 0 ${r_} ${r_}v${h - r_}z`
              return <motion.path key={k} fill={COLOR[k]} initial={false} animate={{ d }} transition={{ ...spring.glide, delay: cascade(i, 8, 0.12) }} />
            })}</motion.g>
          )
        })}
      </Plot>
    </Panel>
  )
}

function Heating() {
  const total = (a: number[]) => a.slice(0, 15).reduce((x, y) => x + y, 0)
  return (
    <Panel title="Heating" note={<span className="inline-flex flex-wrap gap-x-4"><span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-(--p-s1)" />Today, kWh</span><span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-(--p-muted)" />Yesterday</span></span>} table={{ head: ['Hour', 'Today', 'Yesterday'], rows: YESTERDAY.map((b, i) => [`${String(i).padStart(2, '0')}:00`, i < 15 ? HEATING[i]! : '', b]) }}>
      <Plot n={24} height={186} min={0} max={120} ticks={[0, 40, 80, 120]} unit="kWh" title="Heating energy by hour" xTicks={[0, 6, 12, 18, 23].map((h) => [h, `${String(h).padStart(2, '0')}:00`])}
        tip={(i) => <><div className="opacity-80">{String(i).padStart(2, '0')}:00</div>{i < 15 && <TipRow color={COLOR[0]} name="Today" value={`${HEATING[i]} kWh`} />}<TipRow color={v('muted')} name="Yesterday" value={`${YESTERDAY[i]} kWh`} /></>}>
        {({ x, y, at }) => {
          const path = (a: number[]) => a.map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(t).toFixed(1)}`).join('')
          const i = Math.min(at ?? 14, 14)
          return <>
            <motion.path style={{ originY: 1 }} initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ ...spring.heavy, delay: 0.35 }} d={`${path(HEATING.slice(0, 15))}L${x(14)} ${y(0)}L${x(0)} ${y(0)}z`} fill={v('s1')} opacity=".16" />
            <Draw d={path(YESTERDAY)} stroke={v('muted')} strokeWidth="1.500" />
            <Draw delay={0.2} d={path(HEATING.slice(0, 15))} stroke={v('s1')} strokeWidth="2" strokeLinejoin="round" />
            <Dot x={x(i)} y={y(HEATING[i]!)} color={v('s1')} delay={1} />
          </>
        }}
      </Plot>
      <p className="mt-2 text-[13px] text-(--p-muted)">{total(HEATING)} kWh so far, {Math.round((1 - total(HEATING) / total(YESTERDAY)) * 100)}% less than yesterday by this hour.</p>
    </Panel>
  )
}

/** The floor plan is the chart: four houses of two rows, one cell per bay. */
function FloorPlan() {
  const [ref, w] = useWidth()
  const [at, setAt] = useState<[number, number] | null>(null)
  const [lo, hi] = [56, 80]
  const left = 22
  const cw = (w - left) / 14
  const ch = Math.max(18, Math.min(27, cw * 0.8))
  const top = (r: number) => 20 + r * (ch + 2) + Math.floor(r / 2) * 11
  const shade = (x: number) => `color-mix(in oklab, ${v('s1')} ${Math.round(8 + Math.max(0, Math.min(1, (x - lo) / (hi - lo))) * 92)}%, ${v('surface')})`
  const height = top(7) + ch + 2
  return (
    <Panel title="Humidity by bay" note="%, looking north" table={{ head: ['Row', ...Array.from({ length: 14 }, (_, i) => String(i + 1))], rows: BAYS.map((r, i) => [`${'ABCD'[Math.floor(i / 2)]}${(i % 2) + 1}`, ...r]) }}>
      <div ref={ref} className="relative" onPointerLeave={() => setAt(null)}>
        <svg width={w} height={height} role="img" tabIndex={0} aria-label="Humidity by bay. Use the arrow keys to read values." className="block" onBlur={() => setAt(null)}
          onKeyDown={(e) => { const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; if (!d) return; e.preventDefault(); const [r, b] = at ?? [0, -1]; setAt([Math.max(0, Math.min(7, r + d[0]!)), Math.max(0, Math.min(13, b + d[1]!))]) }}>
          {Array.from({ length: 14 }, (_, b) => (b === 0 || (b + 1) % 2 === 0) && <text key={b} x={left + cw * (b + 0.5)} y="11" fontSize="11" textAnchor="middle" fill={v('muted')}>{b + 1}</text>)}
          {[0, 2, 4, 6].map((r) => <text key={r} x="0" y={top(r) + ch + 5} fontSize="13" fontWeight="680" fill={v('text')}>{'ABCD'[r / 2]}</text>)}
          {BAYS.map((row, r) => row.map((h, b) => (
            <rect key={`${r}-${b}`} x={left + cw * b} y={top(r)} width={cw - 2} height={ch} fill={shade(h)} onPointerEnter={() => setAt([r, b])} className="pv-pop" style={{ animationDelay: `${Math.round(cascade(r + b, 21, 0.6) * 1000)}ms` }} />
          )))}
          {at && <motion.g initial={{ x: left + cw * at[1], y: top(at[0]) }} animate={{ x: left + cw * at[1], y: top(at[0]) }} transition={spring.snap} pointerEvents="none"><rect width={cw - 2} height={ch} fill="none" stroke={v('text')} strokeWidth="2" /></motion.g>}
        </svg>
        <AnimatePresence>{at && <Tip key="tip" x={left + cw * (at[1] + 0.5)} y={Math.max(0, top(at[0]) - 34)} w={w}><TipRow name={`${HOUSES[Math.floor(at[0] / 2)]!.name}, bay ${(at[0] % 2) + 1}-${String(at[1] + 1).padStart(2, '0')}`} value={`${BAYS[at[0]]![at[1]]}%`} /></Tip>}</AnimatePresence>
      </div>
      <div className="mt-3 flex items-center gap-2.5 text-[12px] text-(--p-muted)"><span>{lo}</span><span className="h-2 w-28" style={{ background: `linear-gradient(to right in oklab, ${shade(lo)}, ${shade(hi)})` }} /><span>{hi}%</span><span className="ml-auto">B 2-11 is dripping</span></div>
    </Panel>
  )
}

const STATE: Record<string, string> = { Late: 'M8 1.500 15 14H1zM8 6v4M8 11.800v.4', Started: 'M8 2a6 6 0 1 0 6 6H8z', Planned: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 4.500V8l2.500 1.500' }
function Jobs({ done, toggle }: { done: boolean[]; toggle: (i: number) => void }) {
  return (
    <Panel title="Jobs this afternoon" note={`${done.filter(Boolean).length} of ${JOBS.length} done`}>
      <table className="w-full text-left text-[14px]">
        <thead className="text-[13px] text-(--p-muted)"><tr><th className="w-10 pb-2"><span className="sr-only">Done</span></th><th className="pb-2 font-[500]">Job</th><th className="hidden pb-2 font-[500] @xl:table-cell">Bay</th><th className="hidden pb-2 font-[500] @3xl:table-cell">Grower</th><th className="pb-2 text-right font-[500]">Due</th><th className="w-[104px] pb-2 pl-5 font-[500]">State</th></tr></thead>
        <tbody>
          {JOBS.map((j, i) => {
            const state = done[i] ? 'Done' : j.state
            return (
              <motion.tr key={j.job} initial={{ x: 70, opacity: 0 }} whileInView={{ x: 0, opacity: 1 }} viewport={{ once: true, margin: '0px 100px 0px 0px' }} transition={{ ...spring.glide, delay: cascade(i, JOBS.length) }} className="border-t border-(--p-border) hover:bg-(--p-bg)">
                <td><label className="grid h-11 w-9 cursor-pointer place-items-center"><input type="checkbox" checked={done[i]} onChange={() => toggle(i)} aria-label={`${j.job} is done`} className="peer sr-only" /><span className="grid h-[18px] w-[18px] place-items-center border-[1.5px] border-(--p-muted) peer-checked:border-(--p-primary) peer-checked:bg-(--p-primary) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">{done[i] && <svg viewBox="0 0 16 16" width="14" className="text-(--p-on-primary)"><motion.path initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.26, ease: curve.surge }} d="m3 8.500 3.500 3.500L13 4.500" fill="none" stroke="currentColor" strokeWidth="2.500" /></svg>}</span></label></td>
                <td className={`pr-2 font-[560] ${done[i] ? 'text-(--p-muted)' : ''}`}><span className="relative">{j.job}<span aria-hidden className={`absolute inset-x-0 top-[0.8em] h-[1.5px] origin-left bg-current transition-transform duration-300 ease-(--ease-in-out) ${done[i] ? '' : 'scale-x-0'}`} /></span><span className="block text-[12px] font-[450] text-(--p-muted) @xl:hidden">{j.bay}, {j.who}</span></td>
                <td className="hidden font-mono text-[12px] @xl:table-cell">{j.bay}</td>
                <td className="hidden @3xl:table-cell">{j.who}</td>
                <td className="text-right">{j.due}</td>
                <td className="pl-5"><span className={`inline-flex items-center gap-1.5 text-[13px] font-[580] ${state === 'Late' ? 'bg-(--p-accent) px-1.5 py-0.5 text-(--p-on-accent)' : state === 'Started' ? '' : 'text-(--p-muted)'}`}><svg viewBox="0 0 16 16" width="13" fill={state === 'Started' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.600" strokeLinejoin="round" strokeLinecap="round"><path d={state === 'Done' ? 'm3 8.500 3.500 3.500L13 4.500' : STATE[state]} /></svg>{state}</span></td>
              </motion.tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}

const GLASS = <path d="M2 21V9l5-5 5 5 5-5 5 5v12zM12 9v12M7 4v17M17 4v17M2 13h20" />
const NAV = { Today: 'M3 12h4l3-8 4 16 3-8h4', Climate: 'M10 4a2 2 0 0 1 4 0v9a4.500 4.500 0 1 1-4 0zM12 9v8', Harvest: 'M4 20V10M10 20V4M16 20v-8M22 20H2', Heating: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1.500 2 2 2 0-3-1-5 1-9z', Humidity: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', Jobs: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10' }

export function DashboardPreview({ roles }: { roles: Roles }) {
  const [range, setRange] = useState<Range>('day')
  const [shown, setShown] = useState([true, true, true, true])
  const [done, setDone] = useState(JOBS.map(() => false))
  const [tab, setTab] = useState<keyof typeof NAV>('Today')
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const late = JOBS.filter((j, i) => j.state === 'Late' && !done[i]).length
  const go = (k: keyof typeof NAV) => { setTab(k); root.current?.querySelector(`[data-part="${k}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }
  const houses = (cls: string) => HOUSES.map((h, k) => (
    <button key={h.name} type="button" aria-pressed={shown[k]} title={`${shown[k] ? 'Hide' : 'Show'} ${h.name} in the charts`} onClick={() => setShown((s) => { const next = s.map((x, i) => (i === k ? !x : x)); return next.some(Boolean) ? next : s })} className={`flex items-center gap-2.5 text-left hover:bg-(--p-surface) ${shown[k] ? '' : 'text-(--p-muted)'} ${cls}`}>
      <span className="h-3 w-3 shrink-0" style={shown[k] ? { background: COLOR[k] } : { boxShadow: `inset 0 0 0 1.5px ${v('muted')}` }} /><span className="flex-1 whitespace-nowrap">{h.crop}</span><span className="font-mono text-[11px] text-(--p-muted)">{h.name.slice(-1)}</span>
    </button>
  ))
  return (
    <Pv roles={roles} label="Dashboard preview: Lowfield Glasshouses" className="min-h-full text-[14px] leading-[1.4]">
      <div ref={root} className="grid min-h-full grid-cols-[minmax(0,1fr)] @4xl:grid-cols-[196px_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col border-b border-(--p-border) @4xl:border-b-0 @4xl:border-r">
          <div className="flex h-[60px] items-center gap-2.5 px-4 text-[17px] font-[720] tracking-[-0.02em]"><svg viewBox="0 0 24 24" width="24" fill={mx('primary', 22, 'bg')} stroke={v('primary-ink')} strokeWidth="1.800" strokeLinejoin="round">{GLASS}</svg>Lowfield</div>
          <nav aria-label="Lowfield" className="flex gap-1 overflow-x-auto px-2 pb-2 [scrollbar-width:none] @4xl:grid @4xl:gap-0.5">
            {(Object.keys(NAV) as (keyof typeof NAV)[]).map((k) => (
              <button key={k} type="button" aria-current={tab === k ? 'true' : undefined} onClick={() => go(k)} className={`relative isolate flex h-10 shrink-0 items-center gap-2.5 px-2.5 font-[560] @4xl:h-9 ${tab === k ? 'text-(--p-on-primary)' : 'hover:bg-(--p-surface)'}`}>
                {tab === k && <motion.span layoutId={`${id}nav`} transition={spring.glide} className="absolute inset-0 -z-10 bg-(--p-primary)" />}
                <svg viewBox="0 0 24 24" width="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={NAV[k]} /></svg>{k}
                {k === 'Jobs' && late > 0 && <span className="ml-auto bg-(--p-accent) px-1.5 text-[12px] font-[700] text-(--p-on-accent)">{late} late</span>}
              </button>
            ))}
          </nav>
          <div className="hidden px-2 pt-6 @4xl:block"><p className="px-2.5 pb-1.5 text-[13px] text-(--p-muted)">Houses in the charts</p>{houses('h-9 w-full px-2.5')}</div>
          <p className="mt-auto hidden p-4 text-[13px] leading-[1.45] text-(--p-muted) @4xl:block">On shift until 18:00<br /><b className="font-[620] text-(--p-text)">Imani Osei</b></p>
        </aside>
        <main className="min-w-0">
          <div data-part="Today" className="flex min-h-[60px] flex-wrap items-center gap-x-6 gap-y-3 border-b border-(--p-border) px-4 py-3 @3xl:px-5">
            <h2 className="text-[20px] font-[680] tracking-[-0.02em]">Thursday 14 May, 14:20</h2>
            <p className="text-[13px] text-(--p-muted)">Outside 17.4°, light wind from the west, sunset 21:06</p>
            <div role="group" aria-label="Period" className="flex shadow-[inset_0_0_0_1px_var(--p-border)] @3xl:ml-auto">{(['day', 'week'] as const).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} className={`relative isolate h-9 px-3.5 font-[580] ${range === r ? 'text-(--p-bg)' : 'hover:bg-(--p-surface)'}`}>{range === r && <motion.span layoutId={`${id}range`} transition={spring.snap} className="absolute inset-0 -z-10 bg-(--p-text)" />}{r === 'day' ? 'Today' : 'Seven days'}</button>)}</div>
          </div>
          <dl className="grid grid-cols-2 gap-px border-b border-(--p-border) bg-(--p-border) @3xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="col-span-2 flex items-end justify-between gap-4 bg-(--p-primary) p-4 text-(--p-on-primary) @3xl:col-span-1 @3xl:px-5">
              <div><dt>Picked today</dt><dd className="mt-1 whitespace-nowrap text-[clamp(44px,5cqi,60px)] font-[640] leading-[0.95] tracking-[-0.05em]"><Roll value="1,284" /><span className="ml-1.5 text-[18px] tracking-[-0.01em]">kg</span></dd></div>
              <svg viewBox="0 0 120 48" className="w-[38%] max-w-[150px]" role="img" aria-label="Last twelve days, rising">{[22, 25, 19, 28, 30, 26, 33, 31, 37, 35, 40, 46].map((h, i) => <motion.rect key={i} style={{ originY: 1 }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...spring.heavy, delay: 0.1 + cascade(i, 12, 0.4) }} x={i * 10} y={48 - h} width="7" height={h} fill="currentColor" opacity={i === 11 ? 1 : 0.42} />)}</svg>
            </div>
            {[['Water used', '38.6', 'm³', '2.1 below plan'], ['Vents', '34', '% open', 'Closing at 19:30'], ['Bees in flight', '6,200', '', 'Four hives, House A']].map(([a, b, c, d], i) => (
              <div key={a} className={`bg-(--p-bg) p-4 ${i === 2 ? 'col-span-2 @3xl:col-span-1' : ''}`}><dt className="text-(--p-muted)">{a}</dt><dd className="mt-1 whitespace-nowrap text-[30px] font-[620] leading-none tracking-[-0.04em]"><Roll value={b!} /><span className="ml-1 text-[14px] tracking-normal">{c}</span></dd><dd className="mt-2 text-[13px] text-(--p-muted)">{d}</dd></div>
            ))}
          </dl>
          <div className="grid grid-cols-2 border-b border-(--p-border) px-2 py-1 @2xl:grid-cols-4 @4xl:hidden" role="group" aria-label="Houses in the charts">{houses('h-11 px-2')}</div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-px bg-(--p-border) @5xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div data-part="Climate" className="grid min-w-0"><Climate range={range} shown={shown} /></div>
            <div data-part="Humidity" className="grid min-w-0"><FloorPlan /></div>
            <div data-part="Jobs" className="grid min-w-0"><Jobs done={done} toggle={(i) => setDone((d) => d.map((x, k) => (k === i ? !x : x)))} /></div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-px"><div data-part="Harvest" className="grid min-w-0"><Harvest shown={shown} /></div></div>
            <div data-part="Heating" className="grid min-w-0 @5xl:col-span-2"><Heating /></div>
          </div>
        </main>
      </div>
    </Pv>
  )
}
