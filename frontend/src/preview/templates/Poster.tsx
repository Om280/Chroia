import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { contrast, hexToOklch, mixOklab, oklabDistance } from '@/lib/color'
import { cascade, curve, spring } from '@/lib/motion'
import type { Roles } from '../roles'
import { Mass } from '../mass'
import { Draw, mx, Pv, Rise, useLoop, v } from './kit'

/** Palette colours that show on the paper, strongest first, without near-repeats. */
function inks(roles: Roles) {
  const out: string[] = []
  for (const h of [roles.primary, roles.accent, ...[...roles.all].sort((a, b) => hexToOklch(b)[1] - hexToOklch(a)[1]), roles.text])
    if (contrast(h, roles.bg) > 1.18 && out.every((o) => oklabDistance(o, h) > 0.07)) out.push(h)
  return out
}

const TIERS = [{ n: 16, h: 62 }, { n: 8, h: 112 }, { n: 4, h: 212 }, { n: 2, h: 404 }]

/** A viaduct in four tiers: each tier has half the arches of the one above, at twice the size. */
function Span({ roles }: { roles: Roles }) {
  const ink = inks(roles)
  const pick = (i: number) => ink[i % ink.length]!
  let y = 610
  const order = [2, 1, 3, 0]
  return (
    <svg viewBox="0 0 1000 1400" className="block w-full" role="img" aria-label="Poster: Span, twelve walks over twelve bridges, 3 May to 14 June">
      <rect width="1000" height="1400" fill={v('bg')} />
      <g fill={v('text')}>
        {/* One block of type let fall: it lands, and the bridge below takes the load. */}
        <motion.text initial={{ y: -420 }} animate={{ y: 0 }} transition={{ ...spring.heavy, delay: 0.12 }} x="32" y="344" fontSize="372" fontWeight="820" letterSpacing="-26" style={{ fontStretch: '112%' }}>Span</motion.text>
        <motion.g initial={{ x: -1000 }} animate={{ x: 0 }} transition={{ ...spring.heavy, delay: 0.3 }} fontSize="30" fontWeight="640" letterSpacing="-.5">
          <text x="50" y="464">Twelve walks over<tspan x="50" dy="36">twelve bridges</tspan></text>
          <text x="400" y="464">3 May to 14 June<tspan x="400" dy="36">Sundays at ten</tspan></text>
          <text x="720" y="464">Free. Meet at the<tspan x="720" dy="36">Harbour Office</tspan></text>
        </motion.g>
        <Draw delay={0.25} d="M50 538h900" stroke={v('text')} strokeWidth="5" />
        <text x="50" y="581" fontSize="20" fontWeight="560">Bring shoes that can get wet. Led by the engineers who look after the rivets.</text>
      </g>
      {TIERS.map(({ n, h }, t) => {
        const w = 1000 / n
        const r = w * 0.41
        const top = y
        y += h
        const block = pick(order[t]!)
        const foot = top + h - Math.max(0, h - r - w * 0.1)
        return (
          <motion.g key={n} initial={{ y: 860 }} animate={{ y: 0 }} transition={{ ...spring.heavy, delay: cascade(t, 4, 0.42) }}>
            <rect x="0" y={top} width="1000" height={h + 60} fill={block} className="tint" />
            {Array.from({ length: n }, (_, i) => {
              const cx = (i + 0.5) * w
              const others = [roles.bg, ...ink].filter((c) => c !== block && contrast(c, block) > 1.25)
              const fill = others[(i * Math.max(1, others.length - 1) + t) % others.length] ?? roles.bg
              return <motion.path key={i} style={{ originY: 1 }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...spring.heavy, delay: 0.28 + cascade(t, 4, 0.3) + cascade(Math.abs(i - (n - 1) / 2), n / 2, 0.3) }} whileHover={{ scaleY: 0.86, transition: { ...spring.snap, damping: 14 } }} className="tint" fill={fill} d={`M${cx - r} ${top + h + 1}V${foot}a${r} ${r} 0 0 1 ${2 * r} 0V${top + h + 1}z`} />
            })}
          </motion.g>
        )
      })}
    </svg>
  )
}

const frac = (x: number) => x - Math.floor(x)
const rand = (n: number) => frac(Math.sin(n * 127.1 + 11.7) * 43758.5453)

interface Pan { pts: [number, number][]; seed: number }
/** Splits the coast into pans the way salt works grow: long first, then across, never quite square. */
function pans(): Pan[] {
  const out: Pan[] = []
  const at = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  const split = (p: [number, number][], depth: number, seed: number) => {
    const [a, b, c, d] = p as [[number, number], [number, number], [number, number], [number, number]]
    const w = Math.hypot(b[0] - a[0], b[1] - a[1])
    const h = Math.hypot(d[0] - a[0], d[1] - a[1])
    if (depth === 0 || (depth < 3 && rand(seed) < 0.2) || Math.max(w, h) < 90) return void out.push({ pts: p, seed })
    const t = 0.36 + rand(seed + 0.31) * 0.28
    const u = t + (rand(seed + 0.77) - 0.5) * 0.07
    if (w > h * 1.15) {
      const [m, n] = [at(a, b, t), at(d, c, u)]
      split([a, m, n, d], depth - 1, seed * 2 + 1)
      split([m, b, c, n], depth - 1, seed * 2 + 2)
    } else {
      const [m, n] = [at(a, d, t), at(b, c, u)]
      split([a, b, n, m], depth - 1, seed * 2 + 1)
      split([m, n, c, d], depth - 1, seed * 2 + 2)
    }
  }
  split([[-40, -60], [840, -20], [860, 1120], [-20, 1080]], 6, 3)
  return out
}
const PANS = pans()
const inset = (pts: [number, number][], by: number) => {
  const cx = pts.reduce((n, p) => n + p[0], 0) / 4
  const cy = pts.reduce((n, p) => n + p[1], 0) / 4
  return pts.map(([x, y]) => [x + Math.sign(cx - x) * by, y + Math.sign(cy - y) * by] as const)
}
const path = (pts: readonly (readonly [number, number])[]) => `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}z`

function SaltPans({ roles }: { roles: Roles }) {
  const svg = useRef<SVGSVGElement>(null)
  const road = useRef<SVGPathElement>(null)
  const truck = useRef<SVGGElement>(null)
  const drive = useRef(new Mass(0, 1.6, 2.1)).current
  // It sets off heavy, brakes early, and creeps the last few metres.
  useLoop(svg, (_, dt) => {
    const line = road.current
    if (!line?.getPointAtLength || (dt && Math.abs(drive.x - 508) < 0.1 && Math.abs(drive.v) < 0.1)) return
    const at = dt ? drive.to(508, dt) : 508
    const [a, b] = [line.getPointAtLength(at), line.getPointAtLength(at + 4)]
    truck.current?.setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toFixed(1)}) translate(-24 -12)`)
  })
  const shapes = useMemo(() => {
    const pool = roles.all.length > 2 ? roles.all : [...roles.all, mixOklab(roles.all[0]!, roles.all[1] ?? roles.text, 0.35), mixOklab(roles.all[0]!, roles.all[1] ?? roles.bg, 0.7)]
    const light = roles.all.at(-1)!
    return PANS.map(({ pts, seed }) => {
      const c = pool[Math.floor(rand(seed + 5.1) * pool.length)]!
      const next = pool[Math.floor(rand(seed + 8.3) * pool.length)]!
      return { pts, seed, fill: mixOklab(c, next, rand(seed + 2.2) * 0.3), edge: mixOklab(c, light, 0.42) }
    })
  }, [roles])
  return (
    <svg ref={svg} viewBox="0 0 800 1060" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" role="img" aria-label="Salt pans seen from the air">
      <rect width="800" height="1060" fill={mx('a6', 86, 'a4')} />
      {shapes.map(({ pts, fill, edge, seed }) => {
        const [a, b, c, d] = inset(pts, 13) as [[number, number], [number, number], [number, number], [number, number]]
        return (
          <motion.g key={seed} initial={{ scale: 0, rotate: rand(seed) * 24 - 12 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring.heavy, delay: 0.1 + cascade(Math.hypot(pts[0]![0], pts[0]![1]), 1340, 0.6) }}>
            <path d={path(inset(pts, 4.5))} fill={edge} className="tint" />
            <path d={path(inset(pts, 8))} fill={fill} className="tint" />
            {rand(seed + 4) > 0.62 && <path d={path([[a[0], a[1]], [b[0], b[1]], [b[0] + (c[0] - b[0]) * 0.3, b[1] + (c[1] - b[1]) * 0.24], [a[0] + (d[0] - a[0]) * 0.3, a[1] + (d[1] - a[1]) * 0.42]])} fill={edge} opacity=".5" className="tint" />}
            {rand(seed + 9) > 0.8 && [0, 1, 2, 3].map((i) => { const x = a[0] + (b[0] - a[0]) * (0.2 + i * 0.2); const y = a[1] + (d[1] - a[1]) * 0.68; return <g key={i}><path d={`M${x} ${y + 7}l28 9-20 2z`} fill={v('a1')} opacity=".35" /><path d={`M${x - 10} ${y + 8}L${x} ${y - 9}l10 17q-10 5-20 0z`} fill={v('a6')} /></g> })}
          </motion.g>
        )
      })}
      <path d="M-20 742C180 700 300 752 470 716S700 640 830 654" fill="none" stroke={mx('a6', 90, 'a4')} strokeWidth="20" />
      <path d="M-20 742C180 700 300 752 470 716S700 640 830 654" fill="none" stroke={mx('a6', 60, 'a1')} strokeWidth="1.500" strokeDasharray="14 10" ref={road} />
      <g ref={truck}><path d="M3 20h46v5H3z" fill={v('a1')} opacity=".4" /><path d="M0 4h34v16H0zM36 7h11v13H36z" fill={v('primary')} /><path d="M39 10h6v7h-6z" fill={v('a1')} /></g>
    </svg>
  )
}

function Editorial({ roles }: { roles: Roles }) {
  return (
    <article className="@container w-full">
      <div className="grid bg-(--p-bg) @2xl:aspect-[3/2.02] @2xl:grid-cols-2">
        <div className="relative aspect-[4/5] overflow-hidden @2xl:aspect-auto"><SaltPans roles={roles} /></div>
        <div className="relative flex flex-col px-6 pb-6 pt-8 @2xl:px-[3.4cqi] @2xl:pb-[2.2cqi] @2xl:pt-[2.6cqi]">
          <div className="hidden justify-between text-[max(11px,1cqi)] font-[560] @2xl:flex"><span>Saltwork</span><span>Field notes from Vell Marsh</span></div>
          <h3 className="pv-serif relative z-10 text-[19cqi] leading-[0.84] tracking-[-0.045em] @2xl:-ml-[2cqi] @2xl:mt-[3.4cqi] @2xl:text-[11.4cqi]"><Rise delay={0.15}>The salt</Rise><Rise delay={0.26}><i className="text-(--p-primary-ink)">year</i></Rise></h3>
          <p className="pv-serif mt-5 text-[19px] leading-[1.3] @2xl:mt-[3.8cqi] @2xl:max-w-[30cqi] @2xl:text-[max(13px,1.72cqi)]">For five months nothing happens here but evaporation. Then, in nine days in August, forty people lift a whole summer off the ground by hand.</p>
          <div className="pv-serif mt-5 gap-[2cqi] text-[16px] leading-[1.5] hyphens-auto @2xl:mt-auto @2xl:columns-2 @2xl:text-[max(8px,1.06cqi)] @2xl:leading-[1.42]" lang="en-GB">
            <p><span className="float-left pr-[0.07em] pt-[0.05em] text-[3.5em] leading-[0.74] text-(--p-accent-ink)">M</span>arta Quill reads a pan the way other people read a face. Pink means the brine is ready and the algae know it. Green means rain got in. The grey one by the sluice has been sulking since June, and she does not expect it to come round.</p>
            <p className="indent-[1.4em]">Sea enters at the north gate on the spring tide and is walked, pan by pan, towards the village. Each wall is clay, each gate a plank with a rag around it. By the time the water reaches the last row it is one part in four salt and heavy enough to float an egg.</p>
            <p className="indent-[1.4em]">“You do not make it,” she says, raking the first thin crust into a line. “You keep the weather company until it is finished.”</p>
          </div>
          <div className="mt-5 flex items-end justify-between gap-6 border-t border-(--p-text) pt-2 text-[12px] leading-[1.35] @2xl:mt-[2cqi] @2xl:text-[max(8px,0.86cqi)]"><p className="max-w-[36ch] text-(--p-muted)">Opposite: the lower pans in the second week of August, from 300 metres. The truck carries four tonnes.</p><span className="font-[640]">47</span></div>
        </div>
      </div>
    </article>
  )
}

const N = 15
const H = 1000 / 24
const STRIPS = Array.from({ length: N }, (_, i) => ({ y: 168 + i * H, dx: Math.sin(i * 0.47 - 0.5) * 15 * i * 0.62, odd: i % 2 }))
function Strip({ i, clip, pull }: { i: number; clip: string; pull: MotionValue<number> }) {
  const { y, dx, odd } = STRIPS[i]!
  const outer = useTransform(pull, (p) => dx * p)
  const inner = useTransform(pull, (p) => dx * p * -0.8)
  return (
    <motion.g initial={{ x: odd ? 1400 : -1400 }} animate={{ x: 0 }} transition={{ ...spring.heavy, delay: 0.1 + cascade(i, N, 0.5) }}>
      <clipPath id={clip}><rect x="-1600" y={y} width="4200" height={H + 0.6} /></clipPath>
      <g clipPath={`url(#${clip})`}><motion.circle style={{ x: outer }} cx="500" cy="480" r="312" fill={odd ? v('accent') : v('on-primary')} /><motion.circle style={{ x: inner }} cx="500" cy="480" r="150" fill={odd ? v('on-primary') : v('accent')} /></g>
    </motion.g>
  )
}

/** One circle cut into strips, like a sun through a moving blind. The pointer pulls the blind; the record has real inertia. */
function Sleeve() {
  const id = useId()
  const root = useRef<SVGSVGElement>(null)
  const disc = useRef<SVGGElement>(null)
  const spin = useRef({ angle: 0, speed: 0 }).current
  const aim = useMotionValue(1)
  const pull = useSpring(aim, { stiffness: 60, damping: 7, mass: 1.2 })
  useLoop(root, (_, dt) => {
    // 33 rpm is 200 degrees a second. The motor takes hold quickly and the platter runs on when it is cut.
    spin.speed += ((on ? 200 : 0) - spin.speed) * Math.min(1, dt * (on ? 1.8 : 0.9))
    if (spin.speed < 0.2) return
    spin.angle = (spin.angle + spin.speed * dt) % 360
    disc.current?.setAttribute('transform', `rotate(${spin.angle.toFixed(2)} 950 500)`)
  })
  const [on, setOn] = useState(false)
  return (
    <svg ref={root} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); aim.set(-1.6 + ((e.clientX - b.left) / b.width) * 4) }} onPointerLeave={() => aim.set(1)} viewBox="0 0 1480 1000" className="block w-full overflow-visible" role="group" aria-label="Record sleeve: Low Sun, Slow Machines by Ines Halloway and the Long Room">
      <g role="button" tabIndex={0} aria-pressed={on} aria-label={on ? 'Stop the record' : 'Play the record'} className="cursor-pointer" onClick={() => setOn(!on)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOn(!on) } }}>
        <motion.g initial={{ x: -440 }} animate={{ x: on ? 40 : 0 }} transition={{ ...spring.heavy, delay: on ? 0 : 0.2 }}>
          <g ref={disc}>
            <circle cx="950" cy="500" r="476" fill={mx('a1', 88, 'text')} />
            {Array.from({ length: 11 }, (_, i) => <circle key={i} cx="950" cy="500" r={210 + i * 24} fill="none" stroke={mx('a1', 72, 'a5')} strokeWidth={i % 4 === 3 ? 5 : 1.5} />)}
            <path d="M950 24a476 476 0 0 1 238 64L950 500zM950 976a476 476 0 0 1-238-64l238-412z" fill={v('a6')} opacity=".1" />
            <circle cx="950" cy="500" r="168" fill={v('accent')} />
            <g fill={v('on-accent')} textAnchor="middle"><text x="1060" y="512" fontSize="62" fontWeight="300">A</text><text x="1060" y="546" fontSize="18" fontWeight="560">33 rpm</text></g>
            <circle cx="950" cy="500" r="13" fill={mx('land', 24, 'bg')} />
          </g>
        </motion.g>
      </g>
      <g>
        <rect width="1000" height="1000" fill={v('primary')} />
        <clipPath id={id}><rect width="1000" height="1000" /></clipPath>
        <g clipPath={`url(#${id})`}>
          {STRIPS.map((_, i) => <Strip key={i} i={i} clip={`${id}${i}`} pull={pull} />)}
        </g>
        <g fill={v('on-primary')} style={{ fontStretch: '75%' }}>
          <text x="48" y="112" fontSize="86" fontWeight="300" letterSpacing="-2">Low Sun, Slow Machines</text>
          <text x="48" y="950" fontSize="40" fontWeight="500">Ines Halloway and the Long Room</text>
          <text x="952" y="950" fontSize="40" fontWeight="500" textAnchor="end">LR 014</text>
        </g>
        <path d="M999 0v1000" stroke={v('a1')} strokeWidth="2" opacity=".5" />
      </g>
    </svg>
  )
}

const WORKS = { span: 'Swiss poster', salt: 'Editorial spread', sleeve: 'Record sleeve' } as const

/** Sheets pulled off one side of the table and dealt on from the other. */
const TURN = {
  from: (d: number) => ({ x: `${d * 70}vw`, rotate: d * 9 }),
  here: { x: 0, rotate: 0 },
  gone: (d: number) => ({ x: `${d * -110}vw`, rotate: d * -12, transition: { duration: 0.46, ease: curve.launch } }),
}

export function PosterPreview({ roles }: { roles: Roles }) {
  const [[work, dir], set] = useState<[keyof typeof WORKS, number]>(['span', 1])
  const id = useId()
  const keys = Object.keys(WORKS) as (keyof typeof WORKS)[]
  const setWork = (k: keyof typeof WORKS) => k !== work && set([k, Math.sign(keys.indexOf(k) - keys.indexOf(work))])
  const art: Record<keyof typeof WORKS, [ReactNode, string]> = {
    span: [<Span roles={roles} />, 'min(100%, 60vh)'],
    salt: [<Editorial roles={roles} />, 'min(100%, 1240px, 124vh)'],
    sleeve: [<Sleeve />, 'min(100%, 1180px, 116vh)'],
  }
  return (
    <Pv roles={roles} label={`Print preview: ${WORKS[work]}`} className="min-h-full">
      <div className="relative flex min-h-full flex-col items-center overflow-x-clip px-4 pb-8 pt-5 @3xl:px-10 @3xl:pb-12" style={{ background: mx('text', 9, 'bg') }}>
        <div role="tablist" aria-label="Composition" className="mb-6 flex gap-5 @3xl:gap-8">
          {keys.map((k) => <button key={k} type="button" role="tab" aria-selected={work === k} onClick={() => setWork(k)} className={`relative h-11 whitespace-nowrap text-[15px] font-[580] text-(--p-text) ${work === k ? '' : 'opacity-80 hover:opacity-100'}`}>{WORKS[k]}{work === k && <motion.span layoutId={`${id}tab`} transition={spring.glide} className="absolute inset-x-0 bottom-0 h-0.5 bg-current" />}</button>)}
        </div>
        <div role="tabpanel" className="my-auto flex w-full justify-center">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div key={work} custom={dir} variants={TURN} initial="from" animate="here" exit="gone" transition={spring.heavy} style={{ width: art[work][1] }} className={work === 'sleeve' ? 'drop-shadow-[0_24px_40px_rgb(0_0_0/.28)]' : 'shadow-[0_2px_4px_rgb(0_0_0/.12),0_30px_60px_-20px_rgb(0_0_0/.4)]'}>{art[work][0]}</motion.div>
          </AnimatePresence>
        </div>
      </div>
    </Pv>
  )
}
