import { motion, useReducedMotion } from 'framer-motion'
import { useId, useRef, useState, type ReactNode } from 'react'
import { cascade, curve, spring, useMagnet } from '@/lib/motion'
import { Kinetic } from '@/ui/Kinetic'
import type { Roles } from '../roles'
import { mx, Pv, Reveal, Rise, Roll, Slide, useLoop, v } from './kit'
import { Seascape } from './Seascape'

const WIDE = { fontStretch: '125%' }

function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
      <circle cx="16" cy="16" r="16" fill={v('primary')} />
      <path d="M4 18h24l-4 6H9z" fill={v('on-primary')} />
      <path d="M11 11h9l3 5H11z" fill={v('on-primary')} />
    </svg>
  )
}

const STOPS = [
  { id: 'Holm', x: 70, y: 340 }, { id: 'Little Aith', x: 168, y: 262 }, { id: 'Vandsey', x: 286, y: 296 }, { id: 'Brough', x: 352, y: 190 },
  { id: 'Sule', x: 236, y: 132 }, { id: 'Norrick', x: 120, y: 118 }, { id: 'Outer Stack', x: 330, y: 58 },
]
const SAILINGS = {
  summer: [
    { at: '06:40', to: 'Vandsey', via: 'by Little Aith', stops: [0, 1, 2], time: '55 min', note: 'Breakfast served' },
    { at: '08:15', to: 'Norrick', via: 'direct', stops: [0, 5], time: '1 h 10', note: 'Bicycles' },
    { at: '11:30', to: 'Brough', via: 'by Vandsey', stops: [0, 2, 3], time: '1 h 25', note: 'Cars and bicycles' },
    { at: '14:05', to: 'Sule', via: 'by Norrick', stops: [0, 5, 4], time: '1 h 50', note: 'Bicycles' },
    { at: '17:20', to: 'Outer Stack', via: 'by Brough', stops: [0, 3, 6], time: '2 h 30', note: 'Tuesday and Friday' },
  ],
  winter: [
    { at: '08:30', to: 'Vandsey', via: 'by Little Aith', stops: [0, 1, 2], time: '1 h 05', note: 'Breakfast served' },
    { at: '12:00', to: 'Brough', via: 'by Vandsey', stops: [0, 2, 3], time: '1 h 40', note: 'Cars and freight' },
    { at: '15:10', to: 'Norrick', via: 'direct', stops: [0, 5], time: '1 h 20', note: 'Weather allowing' },
  ],
} as const

function Chart({ route }: { route: readonly number[] }) {
  const ids = new Set(route)
  const reduced = useReducedMotion()
  const d = route.map((i, n) => `${n ? 'L' : 'M'}${STOPS[i]!.x} ${STOPS[i]!.y}`).join('')
  return (
    <svg viewBox="0 0 420 400" className="w-full" role="img" aria-label={`Route: ${route.map((i) => STOPS[i]!.id).join(', ')}`}>
      <rect width="420" height="400" fill={mx('water', 15, 'bg')} />
      <path d="M0 60h420M0 140h420M0 220h420M0 300h420M60 0v400M160 0v400M260 0v400M360 0v400" stroke={mx('water', 23, 'bg')} fill="none" />
      <g fill={v('surface')} stroke={mx('water', 42, 'bg')} strokeWidth="1.500">
        <path d="M0 296c30-8 62 4 78 22s14 40-4 52-50 30-74 30z" />
        <path d="M150 244c18-12 44-4 46 14s-12 32-32 30-32-32-14-44z" />
        <path d="M262 270c24-14 58-2 66 20s-8 48-34 46-34-8-44-24 0-34 12-42z" />
        <path d="M334 166c20-10 46 4 46 26s-20 36-38 28-26-46-8-54z" />
        <path d="M214 112c16-14 46-6 48 14s-18 34-36 30-26-32-12-44z" />
        <path d="M92 92c26-16 60 0 60 24s-24 34-46 28-34-40-14-52z" />
        <path d="M318 42c12-8 30 0 30 16s-18 22-28 14-12-24-2-30z" />
      </g>
      <path d="M100 330c60 8 110-30 190-32M76 330C90 250 60 170 112 130" fill="none" stroke={mx('water', 50, 'bg')} strokeWidth="1.500" />
      <motion.path key={d} d={d} fill="none" stroke={v('primary-ink')} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: reduced ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.85, ease: curve.surge }} />
      {STOPS.map((s, i) => (
        <g key={s.id}>
          <motion.circle cx={s.x} cy={s.y} r="8" initial={false} animate={{ scale: ids.has(i) ? 1 : 0.6 }} transition={{ ...spring.snap, damping: 16, delay: ids.has(i) ? cascade(route.indexOf(i), route.length, 0.5) : 0 }} fill={ids.has(i) ? v('accent') : v('muted')} stroke={v('surface')} strokeWidth="2.500" />
          <text x={s.x + (i === 3 || i === 6 ? -12 : 13)} y={s.y - 10} textAnchor={i === 3 || i === 6 ? 'end' : 'start'} fontSize="14" fontWeight={ids.has(i) ? 680 : 480} fill={v('text')} stroke={mx('water', 15, 'bg')} strokeWidth="4" paintOrder="stroke">{s.id}</text>
        </g>
      ))}
    </svg>
  )
}

/** The sea in the porthole tilts and the coffee steams, a little behind the ship. */
function Saloon() {
  const id = useId()
  const root = useRef<SVGSVGElement>(null)
  const view = useRef<SVGGElement>(null)
  const steam = useRef<(SVGPathElement | null)[]>([])
  useLoop(root, (t) => {
    view.current?.setAttribute('transform', `rotate(${(Math.sin(t * 0.8) * 3.4 + Math.sin(t * 1.9) * 0.8).toFixed(2)} 520 206) translate(${(Math.sin(t * 0.31) * 12).toFixed(1)} ${(Math.sin(t * 1.05) * 9).toFixed(1)})`)
    steam.current.forEach((p, i) => {
      const w = (k: number) => (Math.sin(t * 1.7 - k * 1.5 + i * 2) * (3 + k * 4.5)).toFixed(1)
      p?.setAttribute('d', `M${388 + i * 32} 358c${w(1)}-18 ${w(2)}-30 ${w(1.6)}-46s${w(3)}-22 ${w(2.4)}-38`)
    })
  })
  return (
  <svg ref={root} viewBox="0 0 900 620" preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label="A saloon table by a round window, with a cup of coffee and a bun">
    <rect width="900" height="620" fill={mx('hull', 66, 'a1')} />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${i * 80 + 20} 0v430`} stroke={mx('hull', 78, 'a1')} strokeWidth="2" />)}
    <circle cx="520" cy="206" r="172" fill={mx('a6', 78, 'a3')} />
    <circle cx="520" cy="206" r="146" fill={mx('sun', 22, 'a6')} />
    <clipPath id={id}><circle cx="520" cy="206" r="146" /></clipPath>
    <g clipPath={`url(#${id})`}><g ref={view}>
      <circle cx="600" cy="146" r="26" fill={v('sun')} />
      <path d="M440 120q10-10 17 0 8-10 18 0M480 148q7-7 12 0 6-7 13 0" fill="none" stroke={v('a1')} strokeWidth="3" strokeLinecap="round" />
      <path d="M330 240c50-34 110-40 160-12s90 8 130 14h120v30H330z" fill={mx('land', 74, 'a1')} />
      <path d="M330 236q30-7 60 0t60 0 60 0 60 0 60 0 60 0 60 0v60H330z" fill={mx('water', 62, 'a6')} />
      <path d="M330 268q40-11 80 0t80 0 80 0 80 0 80 0v140H330z" fill={v('water')} />
    </g></g>
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <circle key={a} cx={520 + 159 * Math.cos((a * Math.PI) / 180)} cy={206 + 159 * Math.sin((a * Math.PI) / 180)} r="5" fill={mx('a1', 60, 'a3')} />)}
    {/* bench and table */}
    <path d="M0 330h300q22 0 22 22v200H0z" fill={v('water')} />
    <path d="M70 330v220M160 330v220M250 330v220" stroke={mx('water', 74, 'a1')} strokeWidth="4" />
    <path d="M0 452h900v34H0z" fill={mx('a6', 82, 'a3')} />
    <path d="M0 486h900v134H0z" fill={mx('a3', 70, 'a1')} />
    {/* coffee */}
    <path d="M352 372h104c0 46-14 72-52 72s-52-26-52-72z" fill={v('a6')} />
    <path d="M456 384c40-6 40 40-8 38" fill="none" stroke={v('a6')} strokeWidth="10" />
    <path d="M352 372h104v10H352z" fill={v('a1')} />
    <path d="M324 442h160l-14 12H338z" fill={mx('a6', 88, 'a1')} />
    {[0, 1].map((i) => <path key={i} ref={(n) => { steam.current[i] = n }} fill="none" stroke={v('a6')} strokeWidth="5" strokeLinecap="round" opacity=".75" />)}
    {/* bun */}
    <path d="M598 444c-6-50 34-72 82-72s90 24 82 72z" fill={mx('land', 62, 'a1')} />
    <path d="M622 440c0-34 24-48 58-48s60 16 60 44M648 440c0-20 12-28 32-28s34 8 34 26" fill="none" stroke={mx('land', 72, 'a6')} strokeWidth="8" strokeLinecap="round" />
    <path d="M570 442h222l-18 12H588z" fill={v('a6')} />
  </svg>
  )
}

const Soup = () => (
  <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label="A bowl of soup seen from above">
    <rect width="600" height="420" fill={v('water')} />
    <path d="M0 0h600v420H0z M0 70h600M0 140h600M0 210h600M0 280h600M0 350h600M60 0v420M130 0v420M200 0v420M270 0v420M340 0v420M410 0v420M480 0v420M550 0v420" stroke={mx('water', 84, 'a6')} strokeWidth="5" fill="none" />
    <circle cx="286" cy="222" r="162" fill={mx('a1', 30, 'water')} opacity=".5" />
    <circle cx="276" cy="208" r="160" fill={v('a6')} />
    <circle cx="276" cy="208" r="134" fill={mx('a6', 84, 'a1')} />
    <circle cx="276" cy="208" r="126" fill={v('sun')} />
    <path d="M196 190c20-40 80-50 110-22s50 16 62 44-30 68-74 62-112-38-98-84z" fill={mx('a6', 48, 'sun')} />
    <g fill={v('a6')}><rect x="212" y="188" width="36" height="28" rx="5" transform="rotate(-18 230 202)" /><rect x="300" y="216" width="38" height="30" rx="5" transform="rotate(24 318 230)" /><rect x="262" y="140" width="30" height="26" rx="5" transform="rotate(10 276 152)" /></g>
    <g stroke={mx('a1', 74, 'sun')} strokeWidth="5" strokeLinecap="round"><path d="m250 250 16 10M330 170l14-10M214 152l10 14M290 190l14 2M356 254l8-14M236 284l16-2" /></g>
    <path d="m498 60 10 0 4 190q10 60-9 110-20-50-9-110z" fill={v('a6')} />
    <ellipse cx="503" cy="72" rx="24" ry="42" fill={v('a6')} /><ellipse cx="503" cy="72" rx="15" ry="31" fill={mx('a6', 76, 'a1')} />
  </svg>
)

const Bicycle = () => (
  <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label="A bicycle leaning on the deck rail">
    <rect width="600" height="420" fill={mx('sun', 20, 'a6')} />
    <path d="M0 190h600v130H0z" fill={v('water')} />
    <path d="M30 214h80M180 240h50M420 220h110M330 262h70M60 274h40" stroke={mx('a6', 50, 'water')} strokeWidth="4" strokeLinecap="round" />
    <path d="M0 190c60-30 110-34 160-12l40 12z" fill={mx('land', 80, 'a1')} />
    <path d="M0 108h600M0 168h600M0 228h600M50 108v220M250 108v220M450 108v220" stroke={v('a6')} strokeWidth="9" />
    <path d="M0 320h600v100H0z" fill={mx('a3', 60, 'a5')} /><path d="M0 344h600M0 376h600" stroke={mx('a1', 24, 'a5')} strokeWidth="3" />
    <g fill="none" stroke={v('a1')} strokeWidth="9"><circle cx="186" cy="276" r="76" /><circle cx="414" cy="276" r="76" /></g>
    <g stroke={v('a1')} strokeWidth="1.500" opacity=".7">{[0, 30, 60, 90, 120, 150].map((a) => <g key={a}><path d="M112 276h148" transform={`rotate(${a} 186 276)`} /><path d="M340 276h148" transform={`rotate(${a} 414 276)`} /></g>)}</g>
    <path d="m186 276 62-108h118l-76 108zM290 276l-50-130M414 276l-58-146" fill="none" stroke={v('hull')} strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M210 142h58M356 130l-8-22h42q16 2 14 18" fill="none" stroke={v('a1')} strokeWidth="11" strokeLinecap="round" />
    <circle cx="290" cy="276" r="15" fill={v('a1')} /><path d="m290 276 22 36h18" stroke={v('a1')} strokeWidth="7" fill="none" strokeLinecap="round" />
    <path d="M376 134h78v58h-78z" fill={v('a2')} /><path d="M376 152h78M396 134v58M416 134v58M436 134v58" stroke={mx('a2', 60, 'a6')} strokeWidth="3" />
  </svg>
)

const FARES = [
  ['On foot', 'One bag and a window seat', 14, 24],
  ['With a bicycle', 'Roll on at the bow, no booking', 17.5, 30],
  ['Car and driver', 'Up to 5 metres, tied down by us', 46, 80],
] as const
const QUESTIONS = [
  ['What happens in bad weather?', 'We decide by 05:30 and text everyone booked that day. If we stay in harbour your ticket moves to any sailing in the next twelve months, or we refund it the same week.'],
  ['Can I bring a dog?', 'Yes, free, on a lead. The aft saloon has a water bowl, a blanket and Captain Ro’s own terrier, who is friendly until lunch.'],
  ['How early should I arrive?', 'Ten minutes on foot, twenty with a car. The gangway lifts two minutes before departure and the tide does not wait for anyone.'],
  ['Is the ship step-free?', 'From quay to saloon, yes. The upper deck is reached by a lift beside the galley. Tell us about a wheelchair when you book and we will hold the space nearest the window.'],
] as const

const Wrap = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`mx-auto w-full max-w-[1320px] px-5 @2xl:px-10 ${className}`}>{children}</div>
const field = 'h-12 w-full min-w-0 rounded-none border-0 border-b-2 border-(--p-border) bg-transparent text-[16px] font-[560] text-(--p-text) outline-none hover:border-(--p-muted) focus:border-(--p-text) [&>option]:bg-(--p-surface)'
const solid = 'h-12 shrink-0 rounded-full bg-(--p-primary) px-7 text-[15px] font-[620] text-(--p-on-primary) hover:bg-[color-mix(in_oklab,var(--p-primary)_86%,var(--p-on-primary))]'
const heading = 'text-[clamp(30px,3.6cqi,52px)] font-[700] leading-[1] tracking-[-0.04em]'
const enter = { once: true, amount: 0.6 } as const
/** A line drawn across the page, gathering speed. */
const Rule = ({ i = 0, n = 1 }: { i?: number; n?: number }) => <motion.span aria-hidden className="absolute inset-x-0 top-0 block h-0.5 origin-left bg-current" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={enter} transition={{ duration: 1, ease: curve.surge, delay: cascade(i, n, 0.3) }} />

export function WebsitePreview({ roles }: { roles: Roles }) {
  const id = useId()
  const reduced = useReducedMotion()
  const [season, setSeason] = useState<keyof typeof SAILINGS>('summer')
  const [row, setRow] = useState(0)
  const [back, setBack] = useState(false)
  const [menu, setMenu] = useState(false)
  const [found, setFound] = useState('')
  const [sent, setSent] = useState(false)
  const pull = useMagnet(0.2)
  const parts = { Timetable: useRef<HTMLDivElement>(null), 'On board': useRef<HTMLDivElement>(null), Fares: useRef<HTMLDivElement>(null), Questions: useRef<HTMLDivElement>(null) }
  const go = (k: keyof typeof parts) => { setMenu(false); parts[k].current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const links = (Object.keys(parts) as (keyof typeof parts)[]).map((k, i) => (
    <motion.button key={k} type="button" onClick={() => go(k)} initial={reduced ? { opacity: 0 } : { y: -70 }} animate={reduced ? { opacity: 1 } : { y: 0 }} transition={{ ...spring.heavy, delay: 0.25 + cascade(i, 4, 0.24) }} className="group h-11 text-left text-[15px] font-[540]">
      <span className="relative">{k}<span className="absolute inset-x-0 -bottom-1 block h-0.5 origin-right scale-x-0 bg-current transition-transform duration-300 ease-(--ease-in-out) group-hover:origin-left group-hover:scale-x-100" /></span>
    </motion.button>
  ))
  const sailings = SAILINGS[season]
  const active = sailings[row] ?? sailings[0]

  return (
    <Pv roles={roles} label="Website preview: Skerry Line ferries">
      <div className="relative flex min-h-[640px] flex-col overflow-hidden @2xl:min-h-[700px] @5xl:min-h-[min(60cqi,880px)]">
        <Seascape />
        <Wrap className="relative flex items-center justify-between pt-4 @2xl:pt-6">
          <motion.span initial={reduced ? { opacity: 0 } : { x: -220 }} animate={reduced ? { opacity: 1 } : { x: 0 }} transition={{ ...spring.heavy, delay: 0.1 }} className="flex items-center gap-2.5 text-[19px] font-[720] tracking-[-0.03em]" style={WIDE}><Mark />Skerry Line</motion.span>
          <nav className="hidden items-center gap-8 @3xl:flex">{links}</nav>
          <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)} className="h-11 text-[15px] font-[600] @3xl:hidden">{menu ? 'Close' : 'Menu'}</button>
        </Wrap>
        {menu && <Wrap className="relative @3xl:hidden"><motion.nav initial={{ scaleY: 0.2, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={spring.snap} className="mt-2 grid origin-top bg-(--p-surface) px-5 py-3">{links}</motion.nav></Wrap>}
        <Wrap className="relative pt-[clamp(24px,4cqi,60px)]">
          <h2 className="max-w-[12ch] text-[clamp(43px,8.2cqi,118px)] font-[760] leading-[0.9] [text-wrap:balance] tracking-[-0.055em]" style={WIDE}><Kinetic text="Nine islands, one small ship" delay={0.15} span={0.42} widen={false} /></h2>
          <motion.p initial={reduced ? { opacity: 0 } : { x: -90, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ ...spring.heavy, delay: 0.7 }} className="mt-5 max-w-[34ch] text-[clamp(16px,1.500cqi,20px)] font-[480] leading-[1.4]">The Marit has carried people, post and bicycles out of Holm every morning since 1961. Come along.</motion.p>
        </Wrap>
      </div>

      <motion.form initial={reduced ? { opacity: 0 } : { y: 180 }} animate={reduced ? { opacity: 1 } : { y: 0 }} transition={{ ...spring.heavy, delay: 0.55 }} className="relative z-10 mx-auto w-full max-w-[1320px] @2xl:px-10" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); setFound(`${d.get('day')} to ${d.get('to')}: 46 places left on the first sailing.`) }}>
        <div className="-mt-10 grid gap-x-8 gap-y-4 bg-(--p-surface) p-5 @2xl:-mt-14 @2xl:grid-cols-2 @2xl:p-8 @4xl:grid-cols-[1fr_1fr_1fr_auto] @4xl:items-end">
          <label className="block text-[13px] text-(--p-muted)">Sailing to<select name="to" className={field}>{STOPS.slice(1).map((s) => <option key={s.id}>{s.id}</option>)}</select></label>
          <label className="block text-[13px] text-(--p-muted)">Day<select name="day" className={field}>{['Tomorrow', 'Saturday', 'Sunday', 'Next week'].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="block text-[13px] text-(--p-muted)">Travelling<select name="how" className={field}><option>2 people, on foot</option><option>1 person, with a bicycle</option><option>2 people and a car</option></select></label>
          <motion.button {...pull} whileTap={{ scale: 0.94 }} transition={spring.snap} className={solid}>Find a sailing</motion.button>
          {found && <p key={found} role="status" className="text-[15px] font-[560] @2xl:col-span-full"><Rise>{found}</Rise></p>}
        </div>
      </motion.form>

      <div ref={parts.Timetable} className="scroll-mt-4 pb-[clamp(72px,9cqi,140px)] pt-[clamp(64px,8cqi,128px)]">
        <Wrap className="grid gap-10 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] @4xl:gap-16">
          <div>
            <h3 className={`mb-6 ${heading}`} style={WIDE}><Rise>Out of Holm harbour</Rise></h3>
            <Reveal from="left"><Chart route={active.stops} /></Reveal>
          </div>
          <div className="min-w-0 @4xl:pt-3">
            <div role="tablist" aria-label="Season" className="flex gap-7 border-b-2 border-(--p-border)">
              {([['summer', 'Summer', 'May to 14 September'], ['winter', 'Winter', 'until the end of April']] as const).map(([k, t, d]) => (
                <button key={k} type="button" role="tab" aria-selected={season === k} onClick={() => { setSeason(k); setRow(0) }} className={`relative pb-3 text-left ${season === k ? '' : 'text-(--p-muted) hover:text-(--p-text)'}`}>
                  <span className="text-[17px] font-[650]">{t}</span><span className="ml-2 hidden text-[14px] @xl:inline">{d}</span>
                  {season === k && <motion.span layoutId={`${id}season`} transition={spring.glide} className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-(--p-text)" />}
                </button>
              ))}
            </div>
            <ul role="tabpanel" key={season}>
              {sailings.map((s, i) => (
                <li key={s.at}>
                  <Slide i={i} n={sailings.length} x={season === 'summer' ? -120 : 120} className="border-b border-(--p-border)">
                    <button type="button" aria-pressed={i === row} onClick={() => setRow(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && setRow(i)} className="relative grid w-full grid-cols-[84px_1fr_auto] items-baseline gap-x-3 px-2 py-4 text-left @xl:grid-cols-[120px_1.2fr_1fr_auto]">
                      {i === row && <motion.span layoutId={`${id}row`} transition={spring.snap} className="absolute inset-0 -z-10 bg-(--p-surface)" />}
                      <motion.span initial={false} animate={{ x: i === row ? 6 : 0 }} transition={spring.snap} className="font-mono text-[clamp(19px,2cqi,26px)] font-[500] tracking-[-0.06em]">{s.at}</motion.span>
                      <span><b className="text-[18px] font-[650] tracking-[-0.015em]">{s.to}</b> <span className="block text-[14px] text-(--p-muted) @xl:inline">{s.via}</span></span>
                      <span className="hidden text-[14px] text-(--p-muted) @xl:block">{s.note}</span>
                      <span className="font-mono text-[12px]">{s.time}</span>
                    </button>
                  </Slide>
                </li>
              ))}
            </ul>
            <p className="mt-5 max-w-[52ch] text-[14px] text-(--p-muted)">Choose a sailing to see its route. The last boat home leaves every island at least two hours before dark.</p>
          </div>
        </Wrap>
      </div>

      <div ref={parts['On board']} className="scroll-mt-4">
        <Wrap>
          <div className="mb-8 grid items-end gap-4 @3xl:grid-cols-2">
            <h3 className="max-w-[14ch] text-[clamp(34px,5.4cqi,80px)] font-[740] leading-[0.94] tracking-[-0.05em]" style={WIDE}><Rise>The slow way</Rise><Rise delay={0.09}>is the point</Rise></h3>
            <p className="max-w-[44ch] text-[17px] leading-[1.5] text-(--p-muted) @3xl:justify-self-end">No lounges with numbers. One warm saloon, one open deck and a galley that starts baking when the engine does.</p>
          </div>
          <div className="grid gap-x-5 gap-y-9 @3xl:grid-cols-[1.72fr_1fr] @3xl:grid-rows-[auto_auto]">
            <figure className="@3xl:row-span-2 @3xl:flex @3xl:flex-col"><Reveal className="aspect-[4/3] @3xl:aspect-auto @3xl:min-h-0 @3xl:flex-1"><Saloon /></Reveal><figcaption className="mt-3 text-[15px]"><b className="font-[650]">The saloon.</b> <span className="text-(--p-muted)">Twenty-two round windows and a seat at every one.</span></figcaption></figure>
            <figure><Reveal from="right" delay={0.1} className="aspect-[10/7]"><Soup /></Reveal><figcaption className="mt-3 text-[15px]"><b className="font-[650]">The galley.</b> <span className="text-(--p-muted)">Smoked haddock soup, until it runs out.</span></figcaption></figure>
            <figure><Reveal from="right" delay={0.18} className="aspect-[10/7]"><Bicycle /></Reveal><figcaption className="mt-3 text-[15px]"><b className="font-[650]">The deck.</b> <span className="text-(--p-muted)">Lean your bicycle on the rail. Ours is there too.</span></figcaption></figure>
          </div>
        </Wrap>
      </div>

      <div ref={parts.Fares} className="mt-[clamp(72px,9cqi,140px)] scroll-mt-0 bg-(--p-primary) text-(--p-on-primary)">
        <Wrap className="py-[clamp(48px,6cqi,96px)]">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <h3 className={heading} style={WIDE}><Rise>Fares, to any island</Rise></h3>
            <div role="group" aria-label="Ticket" className="flex rounded-full border-2 border-current p-1">
              {['Single', 'Return'].map((t, i) => <button key={t} type="button" aria-pressed={back === !!i} onClick={() => setBack(!!i)} className="relative h-9 rounded-full px-5 text-[15px] font-[600]">{back === !!i && <motion.span layoutId={`${id}fare`} transition={spring.glide} className="absolute inset-0 rounded-full bg-(--p-on-primary)" />}<span className={`relative ${back === !!i ? 'text-(--p-primary)' : ''}`}>{t}</span></button>)}
            </div>
          </div>
          <dl className="mt-8">
            {FARES.map(([name, note, one, two], i) => (
              <div key={name} className="relative grid grid-cols-[1fr_auto] items-baseline gap-x-6 py-5 @3xl:grid-cols-[1.2fr_1fr_20cqi]">
                <Rule i={i} n={4} />
                <dt className="text-[clamp(22px,2.8cqi,40px)] font-[640] leading-[1.05] tracking-[-0.035em]"><Rise delay={cascade(i, 3, 0.2)}>{name}</Rise></dt>
                <dd className="col-span-2 row-start-2 text-[15px] @3xl:col-span-1 @3xl:col-start-2 @3xl:row-start-1">{note}</dd>
                <dd className="text-right text-[clamp(26px,4.4cqi,64px)] font-[720] leading-none tracking-[-0.03em]" style={WIDE}><Roll value={(back ? two : one).toFixed(2)} /></dd>
              </div>
            ))}
          </dl>
          <p className="relative pt-5 text-[15px]"><Rule i={3} n={4} />Under 16s travel free. Islanders pay half, all year.</p>
        </Wrap>
      </div>

      <div ref={parts.Questions} className="scroll-mt-4 py-[clamp(64px,8cqi,128px)]">
        <Wrap className="grid gap-14 @4xl:grid-cols-[minmax(0,8fr)_minmax(0,5fr)] @4xl:gap-20">
          <div>
            <h3 className={`mb-6 ${heading}`} style={WIDE}><Rise>Before you sail</Rise></h3>
            {QUESTIONS.map(([q, a], i) => (
              <details key={q} name={`${id}q`} open={i === 0} className="group border-t border-(--p-border) last:border-b">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-6 text-[18px] font-[600] tracking-[-0.015em] hover:text-(--p-primary-ink) [&::-webkit-details-marker]:hidden">{q}
                  <svg viewBox="0 0 16 16" width="16" className="shrink-0 transition-transform duration-[600ms] ease-(--spring-glide) group-open:rotate-[225deg]" aria-hidden><path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="2" /></svg>
                </summary>
                <p className="max-w-[60ch] pb-6 text-[16px] leading-[1.55] text-(--p-muted)">{a}</p>
              </details>
            ))}
          </div>
          <motion.form initial={reduced ? { opacity: 0 } : { y: 120, rotate: 2.500 }} whileInView={reduced ? { opacity: 1 } : { y: 0, rotate: 0 }} viewport={{ once: true, amount: 0.1 }} transition={spring.heavy} className="self-start bg-(--p-accent) p-6 text-(--p-on-accent) @2xl:p-9" onSubmit={(e) => { e.preventDefault(); setSent(true) }}>
            <h3 className="text-[clamp(26px,2.500cqi,36px)] font-[700] leading-[1.02] [text-wrap:balance] tracking-[-0.035em]" style={WIDE}>A text if the sea says no</h3>
            <p className="mt-3 text-[16px] leading-[1.45]">Storm notices only, sent before six in the morning.</p>
            {sent ? <p role="status" className="mt-8 flex h-12 items-center text-[17px] font-[640]"><Rise>Thank you. We will only text when it blows.</Rise></p> : (
              <div className="mt-8 flex flex-col gap-4">
                <label className="text-[14px]">Mobile number<input required type="tel" inputMode="tel" placeholder="07700 900 161" className="mt-1 block h-12 w-full border-0 border-b-2 border-current bg-transparent text-[18px] font-[560] outline-none placeholder:text-current placeholder:opacity-60 focus:border-b-4" /></label>
                <button className="h-12 rounded-full bg-(--p-on-accent) px-7 text-[15px] font-[620] text-(--p-accent) hover:opacity-85">Send me storm notices</button>
              </div>
            )}
          </motion.form>
        </Wrap>
      </div>

      <footer className="overflow-hidden bg-(--p-surface)">
        <Wrap className="grid gap-8 pt-12 text-[15px] @2xl:grid-cols-3">
          <p>Harbour Office, Fish Quay<br />Holm, HM1 4QE</p>
          <p>Ticket window open 06:00 to 18:00<br />Closed on Christmas Day only</p>
          <p className="text-(--p-muted) @2xl:text-right">Skerry Line is owned by the 1,140 people who live along it.</p>
        </Wrap>
        <motion.p aria-hidden initial="off" whileInView="on" viewport={{ once: true, amount: 0.2 }} className="mt-8 whitespace-nowrap text-center text-[16.4cqi] font-[800] leading-[0.72] tracking-[-0.065em] text-(--p-primary)" style={WIDE}>
          {[...'Skerry Line'].map((ch, i) => <motion.span key={i} className="inline-block whitespace-pre" variants={reduced ? {} : { off: { y: '95%', rotate: i % 2 ? 9 : -9 }, on: { y: '0%', rotate: 0, transition: { ...spring.heavy, delay: cascade(i, 11, 0.4) } } }}>{ch}</motion.span>)}
        </motion.p>
      </footer>
    </Pv>
  )
}
