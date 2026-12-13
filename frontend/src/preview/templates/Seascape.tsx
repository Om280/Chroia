import { useEffect, useId, useRef } from 'react'
import { Mass } from '../mass'
import { mx, useLoop, v } from './kit'

export function Ferry() {
  return (
    <g>
      <path d="M218-12v-34M218-38h16M92-24h36" stroke={v('a1')} strokeWidth="3" />
      <path d="m220-46 22 5-22 6z" fill={v('sun')} />
      <path d="M96 10v-34h28l4 34z" fill={v('sun')} />
      <path d="M96-14h29l1 9H96z" fill={v('a6')} />
      <path d="M190 8v-20h46l10 20z" fill={v('a6')} />
      <path d="M196-6h36l5 8h-41z" fill={mx('a1', 70, 'water')} />
      <path d="M58 32V8h196l8 24z" fill={mx('a6', 90, 'water')} />
      <path d="M30 62V32h244l10 30z" fill={v('a6')} />
      {Array.from({ length: 12 }, (_, i) => <rect key={i} x={70 + i * 14.5} y="15" width="9" height="9" rx="1" fill={mx('a1', 70, 'water')} />)}
      {Array.from({ length: 9 }, (_, i) => <rect key={i} x={44 + i * 25} y="41" width="17" height="11" rx="1.500" fill={i % 4 === 2 ? v('sun') : mx('a1', 70, 'water')} />)}
      <path d="M-6 58h262l10-8h80l-24 46q-5 18-18 18H18Q6 114 3 94z" fill={v('hull')} />
      <path d="M-2 78h330l-6 11H0z" fill={v('a6')} />
      <path d="M262 50v-9h74M280 50v-9M300 50v-9M320 50v-9" stroke={v('a6')} strokeWidth="2" fill="none" />
      <path d="M12 32h18M12 32v26M12 44h18" stroke={v('a6')} strokeWidth="2" fill="none" />
    </g>
  )
}

/** Nearest scrolling ancestor, or null for the page itself. */
function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  return null
}

const LAYER = 'absolute inset-0 h-full w-full overflow-visible will-change-transform'
const box = { viewBox: '0 0 1440 760', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': true } as const
const TILE = 360
/** A swell that repeats every TILE units, filled down to the bottom of the picture. */
const swell = (y: number, amp: number) => `M-720 ${y}q90 ${-2 * amp} 180 0${`t180 0`.repeat(17)}V900H-720z`
const WAVES = [
  { y: 510, amp: 4, speed: 12, fill: mx('water', 92, 'a1'), line: 0.3 },
  { y: 516, amp: 9, speed: 34, fill: mx('water', 80, 'a1'), line: 0.5 },
  { y: 586, amp: 13, speed: 58, fill: mx('water', 66, 'a1'), line: 0.36 },
  { y: 668, amp: 18, speed: 92, fill: mx('water', 52, 'a1'), line: 0.24 },
] as const
const GLITTER = [[906, 530, 220], [936, 541, 168], [890, 553, 120], [962, 566, 130], [934, 602, 92], [986, 618, 74], [956, 634, 60]] as const
const BIRDS = [[1150, 262, 1], [1226, 236, 0.8], [1108, 304, 0.7]] as const
const PUFFS = 9

function Wave({ i, set }: { i: 0 | 1 | 2 | 3; set: (el: SVGSVGElement | null) => void }) {
  const w = WAVES[i]
  return <svg {...box} ref={set} className={LAYER}><path d={swell(w.y, w.amp)} fill={w.fill} stroke={mx('a6', 46, 'water')} strokeOpacity={w.line} strokeWidth="2.500" /></svg>
}

/** Paper sky, three depths of island, four depths of water and a ship with some weight to it, all driven from one loop. */
export function Seascape() {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const el = useRef<Record<string, SVGElement | null>>({})
  const puffs = useRef<(SVGCircleElement | null)[]>([])
  const glints = useRef<(SVGRectElement | null)[]>([])
  const birds = useRef<(SVGGElement | null)[]>([])
  const waves = useRef<(SVGSVGElement | null)[]>([])
  const sim = useRef({
    px: 0, py: 0, off: [0, 120, 40, 260], scroller: undefined as Element | null | undefined, lastScroll: 0, hurry: 0,
    mx: new Mass(0, 26, 8), my: new Mass(0, 26, 8), scroll: new Mass(0, 90, 17), sail: new Mass(-860, 3.2, 2.7), rise: new Mass(250, 9, 4.4), lift: new Mass(90, 16, 6), heave: new Mass(0, 16, 4), pitch: new Mass(0, 14, 3.2),
  }).current

  useEffect(() => {
    const host = root.current!.parentElement!
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const r = host.getBoundingClientRect()
      sim.px = ((e.clientX - r.left) / r.width) * 2 - 1
      sim.py = ((e.clientY - r.top) / r.height) * 2 - 1
      // A quick pass of the pointer pushes the ship.
      sim.pitch.v += Math.max(-9, Math.min(9, e.movementX * 0.09))
    }
    const leave = () => { sim.px = sim.py = 0 }
    host.addEventListener('pointermove', move, { passive: true })
    host.addEventListener('pointerleave', leave)
    return () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave) }
  }, [sim])

  useLoop(root, (t, dt) => {
    const host = root.current!
    const rect = host.getBoundingClientRect()
    if (sim.scroller === undefined) sim.scroller = scrollerOf(host)
    const past = dt ? Math.max(0, Math.min(1.2, ((sim.scroller?.getBoundingClientRect().top ?? 0) - rect.top) / (rect.height || 1))) : 0
    const at = (m: Mass, goal: number) => (dt ? m.to(goal, dt) : goal)
    const k = Math.max(host.clientWidth / 1440, host.clientHeight / 760)
    const x = at(sim.mx, sim.px)
    const y = at(sim.my, sim.py)
    const s = at(sim.scroll, past)
    const rise = at(sim.rise, 0)
    const lift = at(sim.lift, 0)
    sim.hurry += (Math.min(5, Math.abs(past - sim.lastScroll) * 260) - sim.hurry) * Math.min(1, dt * 3)
    sim.lastScroll = past
    const put = (key: string, dx: number, dy: number) => { const n = el.current[key]; if (n) n.style.transform = `translate3d(${(dx * k).toFixed(2)}px,${(dy * k).toFixed(2)}px,0)` }
    put('sun', -x * 10, -y * 7 + rise + s * 190)
    put('far', -x * 18, lift * 0.7 - y * 5 + s * 96)
    put('near', -x * 34, lift - y * 8 + s * 58)
    put('rocks', -x * 78, -y * 18 - s * 120)
    WAVES.forEach((w, i) => {
      sim.off[i] = (sim.off[i]! + w.speed * dt * (1 + sim.hurry)) % TILE
      const n = waves.current[i]
      if (n) n.style.transform = `translate3d(${((-sim.off[i]! - x * (12 + i * 14)) * k).toFixed(2)}px,${((Math.sin(t * (0.9 - i * 0.12) + i) * (1.5 + i * 1.6) - s * i * 26) * k).toFixed(2)}px,0)`
    })
    // The ship rides the second swell: its height under bow and stern gives heave and pitch, through a heavy spring.
    const sail = at(sim.sail, 0)
    const water = (px: number) => -WAVES[1].amp * Math.sin((2 * Math.PI * (px + sim.off[1]!)) / TILE)
    const [stern, bow] = [water(520 + sail), water(690 + sail)]
    const heave = at(sim.heave, (stern + bow) * 0.8)
    const pitch = at(sim.pitch, ((bow - stern) / 170) * 46 - sim.sail.v * 0.006 * (dt ? 1 : 0))
    // A narrow screen crops the sides, so the ship keeps nearer the middle.
    const sx = (host.clientWidth < 640 ? 500 : 430) + sail - x * 22
    el.current.ship?.setAttribute('transform', `translate(${sx.toFixed(2)} ${(398 + heave - s * 18).toFixed(2)}) scale(1.06) rotate(${pitch.toFixed(3)} 160 96)`)
    puffs.current.forEach((c, i) => {
      if (!c) return
      const age = (t * 0.17 + i / PUFFS) % 1
      const up = 1 - (1 - age) ** 2.2
      c.setAttribute('transform', `translate(${(sx + 118 - age * 190 - age * sim.sail.v * 0.12 + Math.sin(t * 0.8 + i * 2.1) * 12 * age).toFixed(1)} ${(368 + heave - up * 96 - s * 18).toFixed(1)}) scale(${(0.28 + age * 1.5).toFixed(3)})`)
      c.style.opacity = String(Math.min(1, age * 9) * (1 - age) ** 1.4 * 0.62)
    })
    glints.current.forEach((r, i) => {
      if (!r) return
      const beat = Math.sin(t * (1.5 + i * 0.23) + i * 1.9) * 0.5 + Math.sin(t * (2.6 - i * 0.14) + i) * 0.3
      r.setAttribute('transform', `translate(${(1012 - x * (14 + i * 7) + Math.sin(t * 0.7 + i) * 9).toFixed(1)} ${(GLITTER[i]![1] + Math.sin(t * 1.1 + i * 0.8) * 2).toFixed(1)}) scale(${Math.max(0.06, (0.72 + beat * 0.5) * (1 - rise / 250)).toFixed(3)} 1)`)
    })
    birds.current.forEach((b, i) => {
      if (!b) return
      const [bx, by, size] = BIRDS[i]!
      // Beat, beat, glide.
      const phase = (t * 0.62 + i * 0.37) % 1
      const flap = phase < 0.55 ? Math.cos((phase / 0.55) * Math.PI * 4) : 1
      const a = t * (0.21 + i * 0.03) + i * 1.4
      b.setAttribute('transform', `translate(${(bx + Math.sin(a) * 96 - x * (44 + i * 16)).toFixed(1)} ${(by + Math.sin(a * 2) * 24 - y * 16 + s * (40 + i * 30) - rise * 0.5).toFixed(1)}) rotate(${(Math.cos(a) * 9).toFixed(1)}) scale(${size} ${(size * (0.45 + flap * 0.65)).toFixed(3)})`)
    })
  })

  const keep = (key: string) => (n: SVGElement | null) => { el.current[key] = n }
  return (
    <div ref={root} className="absolute inset-0 overflow-hidden" aria-hidden>
      <svg {...box} className="absolute inset-0 h-full w-full">
        <defs><linearGradient id={`${id}sky`} x2="0" y2="1"><stop offset=".2" stopColor={v('bg')} /><stop offset=".66" stopColor={mx('sun', 30, 'bg')} /></linearGradient></defs>
        <rect x="-400" y="-200" width="2240" height="960" fill={`url(#${id}sky)`} />
      </svg>
      {/* Right of the headline when there is room, behind the ship when there is not. */}
      <svg {...box} ref={keep('sun')} className={LAYER}><g className="-translate-x-[100px] @3xl:translate-x-0"><circle cx="1012" cy="366" r="104" fill={v('sun')} /></g></svg>
      <svg {...box} className={LAYER.replace('will-change-transform', '')}>
        {BIRDS.map((_, i) => <g key={i} ref={(n) => { birds.current[i] = n }}><path d="M-21 1Q-11-12 0 0Q11-12 21 1" fill="none" stroke={v('text')} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></g>)}
      </svg>
      <svg {...box} ref={keep('far')} className={LAYER}><path d="M-200 800V470C-120 462-60 452 0 450c70-8 120-40 190-44s110 34 190 30 120-62 210-62 130 58 220 60 130-30 210-26 110 48 190 44 130-58 230-60c80-2 160 20 240 34v374z" fill={mx('land', 34, 'bg')} /></svg>
      <svg {...box} ref={keep('near')} className={LAYER}>
        <path d="M-200 800V500C-120 500-60 496 0 492c90-2 130-44 220-48s130 34 230 40h220c90 0 120-6 180-14 90-4 130-26 220-36 70-8 90 18 160 16s130-32 230-30c70 0 120 18 180 30v350z" fill={mx('land', 72, 'bg')} />
        <path d="M1226 440l5-66h18l5 66z" fill={v('a6')} />
        <path d="M1229.500 400h21l1.500 18h-24zM1230 362h20v12h-20zM1228 362l12-12 12 12z" fill={v('hull')} />
        <path d="M1235 364h10v8h-10z" fill={v('sun')} />
        <path d="M176 448v-18l14-11 14 11v18zM212 446v-13l11-9 11 9v13z" fill={v('a6')} />
        <path d="m173 431 17-14 17 14zM209 434l14-11 14 11z" fill={v('sun')} />
      </svg>
      <Wave i={0} set={(n) => { waves.current[0] = n }} />
      <svg {...box} className={LAYER.replace('will-change-transform', '')}>
        {Array.from({ length: PUFFS }, (_, i) => <circle key={i} r="20" ref={(n) => { puffs.current[i] = n }} fill={mx('muted', 44, 'bg')} />)}
        <g ref={keep('ship')}><Ferry /></g>
      </svg>
      <Wave i={1} set={(n) => { waves.current[1] = n }} />
      <Wave i={2} set={(n) => { waves.current[2] = n }} />
      <svg {...box} className={LAYER.replace('will-change-transform', '')}><g className="-translate-x-[100px] @3xl:translate-x-0">{GLITTER.map(([, , w], i) => <rect key={i} ref={(n) => { glints.current[i] = n }} x={-w / 2} width={w} height={3 + i * 0.7} rx="2" fill={v('sun')} opacity={0.92 - i * 0.07} />)}</g></svg>
      <Wave i={3} set={(n) => { waves.current[3] = n }} />
      <svg {...box} ref={keep('rocks')} className={LAYER}>
        <path d="M-200 960V650C-120 650-50 676 0 664c50-14 80-38 130-40 60-2 80 24 130 34 70 14 130 40 200 130v172zM1640 960V640c-80-20-130-6-200 0-60-4-90 26-150 34s-130 30-210 110v176z" fill={v('a1')} />
        <path d="M120 628l3-24m4 25 5-30m2 31 8-22m1170 74 4-26m4 25 8-30m2 28 9-22" stroke={v('a1')} strokeWidth="2.500" strokeLinecap="round" />
      </svg>
    </div>
  )
}
