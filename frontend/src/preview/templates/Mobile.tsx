import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, useVelocity } from 'framer-motion'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cascade, curve, spring } from '@/lib/motion'
import type { Roles } from '../roles'
import { Mass } from '../mass'
import { mx, Pv, Roll, useLoop, v } from './kit'

type Shape = 'boule' | 'tin' | 'baguette' | 'flat'
interface Step { name: string; tip: string; min: number }
interface Recipe { name: string; note: string; shape: Shape; hours: string; water: number; quick: boolean; rye: boolean; flour: [string, number][]; steps: Step[] }

const RECIPES: Recipe[] = [
  { name: 'Harbour boule', note: 'Dark crust, open crumb', shape: 'boule', hours: '9 h 30', water: 78, quick: false, rye: false, flour: [['Strong white flour', 400], ['Wholemeal flour', 100], ['Water', 390], ['Starter', 100], ['Salt', 10]],
    steps: [{ name: 'Mix', tip: 'Until no dry flour is left', min: 15 }, { name: 'Stretch and fold', tip: 'Four corners, then turn the bowl', min: 120 }, { name: 'Bulk prove', tip: 'It should wobble like a custard', min: 210 }, { name: 'Shape', tip: 'Tight skin, seam down', min: 20 }, { name: 'Cold prove', tip: 'Lidded, middle shelf of the fridge', min: 160 }, { name: 'Bake', tip: 'Lid off for the last twenty', min: 45 }] },
  { name: 'Monday tin loaf', note: 'Soft, for toast', shape: 'tin', hours: '4 h 10', water: 68, quick: true, rye: false, flour: [['Strong white flour', 500], ['Milk', 340], ['Butter', 30], ['Yeast', 5], ['Salt', 9]],
    steps: [{ name: 'Mix', tip: 'Warm milk first, then the flour', min: 15 }, { name: 'Knead', tip: 'Ten minutes, no extra flour', min: 10 }, { name: 'Prove', tip: 'Doubled, about the size of a melon', min: 120 }, { name: 'Second prove', tip: 'A thumb above the tin', min: 65 }, { name: 'Bake', tip: 'Turn it out when it sounds hollow', min: 40 }] },
  { name: 'Seeded rye', note: 'Better on day three', shape: 'tin', hours: '14 h', water: 92, quick: false, rye: true, flour: [['Dark rye flour', 420], ['Pumpkin seeds', 80], ['Water', 385], ['Starter', 150], ['Treacle', 25], ['Salt', 11]],
    steps: [{ name: 'Soak the seeds', tip: 'Boiling water, then leave them', min: 60 }, { name: 'Mix', tip: 'A thick paste, not a dough', min: 15 }, { name: 'Prove', tip: 'Cracks across the top', min: 300 }, { name: 'Bake', tip: 'Low and long', min: 75 }] },
  { name: 'Garden focaccia', note: 'Tomato, thyme, good oil', shape: 'flat', hours: '3 h 20', water: 82, quick: true, rye: false, flour: [['Strong white flour', 450], ['Water', 370], ['Olive oil', 50], ['Yeast', 4], ['Salt', 10]],
    steps: [{ name: 'Mix', tip: 'It will be very wet', min: 10 }, { name: 'Prove', tip: 'Lots of bubbles at the sides', min: 110 }, { name: 'Dimple', tip: 'Oiled fingers, right to the bottom', min: 20 }, { name: 'Bake', tip: 'Until the edges fry', min: 25 }] },
  { name: 'Two baguettes', note: 'One to eat walking home', shape: 'baguette', hours: '5 h 45', water: 72, quick: true, rye: false, flour: [['French white flour', 500], ['Water', 360], ['Yeast', 3], ['Salt', 10]],
    steps: [{ name: 'Mix', tip: 'Rest it twenty minutes halfway', min: 30 }, { name: 'Prove', tip: 'Fold once an hour', min: 180 }, { name: 'Shape', tip: 'Roll from the middle outwards', min: 25 }, { name: 'Last prove', tip: 'On a floured cloth', min: 45 }, { name: 'Bake', tip: 'With a tray of water below', min: 24 }] },
]

const CRUST = mx('sun', 72, 'a1')
const LIGHT = mx('sun', 46, 'a6')

function Loaf({ shape, className }: { shape: Shape; className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={className} aria-hidden>
      {shape === 'boule' && <>
        <path d="M10 92C6 50 40 22 80 22s74 28 70 70c-1 10-139 10-140 0z" fill={CRUST} />
        <path d="M22 78c2-32 28-46 58-46s50 14 56 40c-24-18-84-20-114 6z" fill={v('sun')} />
        <path d="M44 66c22-16 56-18 78-4-26-4-54-2-78 4zM56 48c14-8 34-10 50-4-18 0-34 0-50 4z" fill={LIGHT} />
        <path d="M34 86c30-14 66-14 94 0" stroke={LIGHT} strokeWidth="2" fill="none" opacity=".7" />
      </>}
      {shape === 'tin' && <>
        <path d="M14 50c-8-22 14-32 34-28 14-10 50-10 64 0 20-4 42 6 34 28l-5 46q-1 6-8 6H27q-7 0-8-6z" fill={CRUST} />
        <path d="M20 46c-4-14 12-20 30-16 16-8 44-8 60 0 18-4 34 2 30 16-34-10-86-10-120 0z" fill={v('sun')} />
        <path d="M50 38c20-8 42-8 62 0-20-2-42-2-62 0z" fill={LIGHT} />
        <path d="M20 58h120M22 74h116M24 90h112" stroke={v('sun')} strokeWidth="2" opacity=".55" />
      </>}
      {shape === 'baguette' && <g transform="rotate(-24 80 60)">
        {[34, 66].map((y) => <g key={y}><path d={`M-4 ${y + 11}q10-13 30-13h108q20 0 30 13-10 13-30 13H26q-20 0-30-13z`} fill={CRUST} />{[28, 54, 80, 106].map((x) => <path key={x} d={`M${x} ${y + 17}q8-14 26-14-8 12-26 14z`} fill={LIGHT} />)}</g>)}
      </g>}
      {shape === 'flat' && <>
        <path d="M18 42 92 18q8-2 14 3l40 32q8 7-1 12L72 98q-8 4-15-2L15 56q-8-10 3-14z" fill={CRUST} />
        <path d="M22 42 92 20q6-2 11 2l36 30q7 6-1 10L70 92q-7 3-13-2L20 53q-6-8 2-11z" fill={v('sun')} />
        {[[46, 46], [76, 38], [100, 40], [64, 62], [92, 56], [114, 56], [80, 76]].map(([x, y], i) => i % 2 ? <ellipse key={i} cx={x} cy={y} rx="8" ry="5.500" fill={LIGHT} /> : <circle key={i} cx={x} cy={y} r="7" fill={v('hull')} />)}
        <path d="m56 54 6-5m24 0 6 4m10 14 7-4m-46 12 5-6" stroke={mx('land', 60, 'a1')} strokeWidth="3" strokeLinecap="round" />
      </>}
    </svg>
  )
}

const clock = (min: number) => `${Math.floor(min / 60)}:${String(Math.floor(min % 60)).padStart(2, '0')}`
const HEAD = 'font-[780] leading-[0.92] tracking-[-0.025em] [font-stretch:75%]'

interface Kitchen {
  bake: number; step: number; left: number; running: boolean; fed: number; toggles: Record<string, boolean>
  start: (i: number) => void; go: (step: number) => void; play: () => void; feed: () => void; toggle: (k: string) => void
}
type Screen = 'today' | 'recipes' | 'starter'

/** Each arc is one step of the recipe, as long as that step takes. */
function Dial({ recipe, step, left }: { recipe: Recipe; step: number; left: number }) {
  const total = recipe.steps.reduce((n, s) => n + s.min, 0)
  const R = 136
  const C = 2 * Math.PI * R
  let at = 0
  return (
    <svg viewBox="0 0 320 320" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
      {recipe.steps.map((s, i) => {
        const len = (s.min / total) * C
        const start = at
        at += len
        const done = i < step ? 1 : i === step ? 1 - left / s.min : 0
        const w = Math.max(len - 15, 2)
        return (
          <g key={s.name} fill="none" strokeWidth="11" strokeLinecap="round">
            <circle cx="160" cy="160" r={R} stroke={mx('on-primary', 24, 'primary')} strokeDasharray={`${w} ${C}`} strokeDashoffset={-start - 7} />
            {/* Ticks like a clock: each minute the arc jumps on and settles. */}
            <circle cx="160" cy="160" r={R} stroke={v('on-primary')} strokeDashoffset={-start - 7} style={{ strokeDasharray: `${w * done} ${C}`, opacity: done > 0.004 ? 1 : 0, transition: `stroke-dasharray 750ms var(--spring-glide) ${Math.abs(i - step) * 45}ms` }} />
          </g>
        )
      })}
    </svg>
  )
}

function Today({ k, open }: { k: Kitchen; open: (s: Screen) => void }) {
  const r = RECIPES[k.bake]!
  const s = r.steps[k.step]!
  const id = useId()
  const round = 'grid h-12 w-12 place-items-center rounded-full disabled:opacity-35'
  return (
    <>
      <div className="rounded-b-[34px] bg-(--p-primary) px-5 pb-6 pt-12 text-(--p-on-primary)">
        <div className="flex items-baseline justify-between"><h3 className={`text-[32px] ${HEAD}`}>{r.name}</h3><button type="button" className="h-8 text-[14px] font-[560] underline underline-offset-4" onClick={() => open('recipes')}>Change</button></div>
        <div className="relative mx-auto mt-4 grid aspect-square w-[min(270px,84%)] place-items-center">
          <Dial recipe={r} step={k.step} left={k.left} />
          <div className="relative text-center">
            <motion.div key={r.name} initial={{ y: -70, scale: 0.5, rotate: -24 }} animate={{ y: 0, scale: 1, rotate: 0 }} transition={spring.heavy}><Loaf shape={r.shape} className="mx-auto -mb-1 w-[104px]" /></motion.div>
            <p className={`text-[64px] ${HEAD}`}><Roll value={clock(k.left)} /></p>
            <p className="mt-1 text-[13px] font-[540]">left of {s.name.toLowerCase()}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-center gap-5">
          <button type="button" aria-label="Previous step" className={`${round} hover:bg-(--p-on-primary)/15`} disabled={k.step === 0} onClick={() => k.go(k.step - 1)}><svg viewBox="0 0 24 24" width="24" fill="currentColor"><path d="M19 5v14L8 12zM5 5h2.500v14H5z" /></svg></button>
          <button type="button" aria-label={k.running ? 'Pause timer' : 'Start timer'} className={`${round} !h-[60px] !w-[60px] bg-(--p-on-primary) text-(--p-primary) hover:opacity-90`} onClick={k.play}><motion.svg key={String(k.running)} initial={{ scale: 0.4, rotate: -70 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring.snap, damping: 20 }} viewBox="0 0 24 24" width="28" fill="currentColor"><path d={k.running ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 4.500v15L20 12z'} /></motion.svg></button>
          <button type="button" aria-label="Next step" className={`${round} hover:bg-(--p-on-primary)/15`} disabled={k.step === r.steps.length - 1} onClick={() => k.go(k.step + 1)}><svg viewBox="0 0 24 24" width="24" fill="currentColor"><path d="M5 5v14l11-7zM16.500 5H19v14h-2.500z" /></svg></button>
        </div>
      </div>
      <ol className="px-5 py-3">
        {r.steps.map((x, i) => (
          <li key={x.name} className={i ? 'border-t border-(--p-border)' : ''}>
            <button type="button" aria-current={i === k.step ? 'step' : undefined} onClick={() => k.go(i)} className="flex min-h-[56px] w-full items-center gap-3.5 py-2 text-left">
              <span className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full ${i === k.step ? 'text-(--p-on-accent)' : i < k.step ? 'bg-(--p-text) text-(--p-bg)' : 'shadow-[inset_0_0_0_2px_var(--p-border)]'}`}>
                {i < k.step ? <svg viewBox="0 0 16 16" width="14"><path d="m3 8.500 3.500 3.500L13 4.500" fill="none" stroke="currentColor" strokeWidth="2.200" /></svg> : i === k.step ? <><motion.span layoutId={`${id}step`} transition={spring.glide} className="absolute inset-0 rounded-full bg-(--p-accent)" /><span className="relative h-2 w-2 rounded-full bg-current" /></> : null}
              </span>
              <span className="min-w-0 flex-1"><span className={`block text-[16px] leading-tight ${i === k.step ? 'font-[700]' : 'font-[540]'}`}>{x.name}</span>{i === k.step && <span className="block text-[14px] text-(--p-muted)">{x.tip}</span>}</span>
              <span className="text-[14px] text-(--p-muted)">{x.min >= 60 ? clock(x.min) + ' h' : x.min + ' min'}</span>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}

const FILTERS = [['All', () => true], ['Under six hours', (r: Recipe) => r.quick], ['Rye', (r: Recipe) => r.rye]] as const
const TILE = ['land', 'water', 'accent', 'primary', 'sun'] as const

function Recipes({ onPick }: { onPick: (i: number) => void }) {
  const [f, setF] = useState(0)
  const id = useId()
  const shown = RECIPES.filter(FILTERS[f]![1])
  return (
    <div className="px-5 pb-5 pt-12">
      <h3 className={`text-[44px] ${HEAD}`}>What are we baking?</h3>
      <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" role="group" aria-label="Filter recipes">
        {FILTERS.map(([label], i) => <button key={label} type="button" aria-pressed={f === i} onClick={() => setF(i)} className={`relative h-10 shrink-0 rounded-full px-4 text-[14px] font-[600] shadow-[inset_0_0_0_1.5px_var(--p-border)] ${f === i ? 'text-(--p-bg)' : 'hover:shadow-[inset_0_0_0_1.5px_var(--p-muted)]'}`}>{f === i && <motion.span layoutId={`${id}filter`} transition={spring.glide} className="absolute inset-0 rounded-full bg-(--p-text)" />}<span className="relative">{label}</span></button>)}
      </div>
      <ul className="relative mt-4">
        <AnimatePresence mode="popLayout" initial={false}>
          {RECIPES.map((r, i) => shown.includes(r) && (
            <motion.li key={r.name} layout="position" initial={{ x: 160, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -300, transition: { duration: 0.24, ease: curve.launch, delay: cascade(i, 5, 0.1) } }} transition={{ ...spring.glide, delay: cascade(shown.indexOf(r), shown.length, 0.16) }}>
              <motion.button type="button" onClick={() => onPick(i)} initial="rest" whileHover="near" whileTap="held" className="flex w-full items-center gap-4 py-2 text-left">
                <motion.span variants={{ held: { scale: 0.93 } }} transition={spring.snap} className="grid h-[92px] w-[104px] shrink-0 place-items-center rounded-[20px]" style={{ background: mx(TILE[i]!, 30, 'surface') }}><motion.span variants={{ near: { y: -7, rotate: -6, scale: 1.1 } }} transition={{ ...spring.snap, damping: 18 }}><Loaf shape={r.shape} className="w-[84px]" /></motion.span></motion.span>
                <span className="min-w-0 flex-1"><span className={`block text-[24px] ${HEAD}`}>{r.name}</span><span className="mt-1 block text-[14px] leading-snug text-(--p-muted)">{r.note}<br />{r.hours}, {r.water}% water</span></span>
              </motion.button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  )
}

function Sheet({ index, onClose, onStart }: { index: number; onClose: () => void; onStart: () => void }) {
  const r = RECIPES[index]!
  const id = useId()
  const [n, setN] = useState(1)
  // The loaf has weight: it lags behind the sheet, tips with its speed and rocks to a stop.
  const y = useMotionValue(700)
  const sway = useSpring(useTransform(useVelocity(y), [-2600, 2600], [16, -16]), { stiffness: 170, damping: 9, mass: 1.1 })
  const shade = useTransform(y, [0, 520], [1, 0])
  const step = 'grid h-11 w-11 place-items-center rounded-full text-[22px] leading-none shadow-[inset_0_0_0_1.5px_var(--p-border)] hover:shadow-[inset_0_0_0_1.5px_var(--p-muted)] disabled:opacity-35'
  return (
    <>
      <motion.div className="absolute inset-0 z-20 bg-black/45" style={{ opacity: shade }} onClick={onClose} />
      <motion.div
        role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
        style={{ y }} initial={{ y: 700 }} animate={{ y: 0 }} exit={{ y: 700, transition: { ...spring.glide, damping: 34 } }} transition={spring.glide}
        drag="y" dragTransition={{ bounceStiffness: 230, bounceDamping: 24 }} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }} onDragEnd={(_, i) => (i.offset.y > 90 || i.velocity.y > 500) && onClose()}
        className="absolute inset-x-0 bottom-0 z-30 touch-none rounded-t-[30px] bg-(--p-surface) px-5 pb-6 pt-3 outline-none after:absolute after:inset-x-0 after:top-full after:h-40 after:bg-(--p-surface)"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-(--p-border)" />
        <div className="mt-4 grid h-[150px] place-items-center rounded-[24px]" style={{ background: mx(TILE[index]!, 34, 'surface') }}><motion.div style={{ rotate: sway }} className="origin-bottom"><Loaf shape={r.shape} className="w-[190px]" /></motion.div></div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <div><h4 id={id} className={`text-[32px] ${HEAD}`}>{r.name}</h4><p className="mt-1 text-[14px] text-(--p-muted)">{r.hours} from bowl to board</p></div>
          <div className="flex items-center gap-1" role="group" aria-label="Loaves"><button type="button" aria-label="Fewer loaves" disabled={n === 1} className={step} onClick={() => setN(n - 1)}>−</button><output className="grid w-7 place-items-center text-[18px] font-[700]"><Roll value={String(n)} /></output><button type="button" aria-label="More loaves" disabled={n === 4} className={step} onClick={() => setN(n + 1)}>+</button></div>
        </div>
        <dl className="mt-3 text-[15px]">{r.flour.map(([name, g]) => <div key={name} className="flex justify-between border-t border-(--p-border) py-2"><dt>{name}</dt><dd className="flex items-center font-[640]"><Roll value={(g * n).toLocaleString('en-GB')} />&nbsp;g</dd></div>)}</dl>
        <button type="button" onClick={onStart} className="mt-3 h-[54px] w-full rounded-full bg-(--p-primary) text-[17px] font-[680] text-(--p-on-primary) hover:opacity-90">Start this bake</button>
      </motion.div>
    </>
  )
}

/** Rise of a starter after feeding, as a share of the jar. */
const rise = (h: number) => 0.3 + 0.52 * Math.exp(-(((h - 6) / 3.1) ** 2)) * (h < 0 ? 0 : 1)

const BUBBLES = [[28, 30, 6], [62, 24, 8], [94, 36, 5], [44, 58, 9], [84, 66, 7], [24, 84, 5], [66, 92, 6], [104, 98, 8]] as const
/** A jar of something alive: it climbs and drops on a spring, slops when the level jumps or the pointer knocks it, and breathes bubbles. */
function Jar({ level }: { level: number }) {
  const id = useId()
  const root = useRef<SVGSVGElement>(null)
  const dough = useRef<SVGPathElement>(null)
  const holes = useRef<(SVGCircleElement | null)[]>([])
  const sim = useRef({ top: new Mass(170, 26, 5.5), tilt: new Mass(0, 90, 4.2) }).current
  useLoop(root, (t, dt) => {
    const goal = 170 - level * 138
    const top = dt ? sim.top.to(goal, dt) : goal
    sim.tilt.v += sim.top.v * dt * 6
    const tilt = sim.tilt.to(0, dt)
    const edge = (x: number) => top + 4 + ((x - 65) / 53) * tilt + Math.sin(t * 1.6 + x * 0.07) * (1.6 + Math.abs(tilt) * 0.16)
    dough.current?.setAttribute('d', `M0 ${edge(0).toFixed(1)}C22 ${(edge(22) - 4).toFixed(1)} 44 ${(edge(44) + 3).toFixed(1)} 65 ${edge(65).toFixed(1)}S108 ${(edge(108) + 4).toFixed(1)} 130 ${edge(130).toFixed(1)}V200H0z`)
    BUBBLES.forEach(([x, y, r], i) => {
      const up = (t * (2.2 + i * 0.5) + y) % 120
      const n = holes.current[i]
      n?.setAttribute('cx', (x + Math.sin(t * 0.7 + i * 2) * 3).toFixed(1))
      n?.setAttribute('cy', (edge(x) + 130 - up).toFixed(1))
      n?.setAttribute('r', (r * Math.min(1, up / 26, (120 - up) / 8)).toFixed(2))
    })
  })
  return (
    <svg ref={root} viewBox="0 0 130 190" className="w-[136px] shrink-0" role="img" aria-label={`Jar ${Math.round(level * 100)}% full`} onPointerMove={(e) => { sim.tilt.v += Math.max(-60, Math.min(60, e.movementX * 5)) }}>
      <path d="M18 34h94q6 0 6 10v124q0 14-14 14H26q-14 0-14-14V44q0-10 6-10z" fill={mx('a6', 38, 'accent')} />
      <clipPath id={id}><path d="M18 34h94q6 0 6 10v124q0 14-14 14H26q-14 0-14-14V44q0-10 6-10z" /></clipPath>
      <g clipPath={`url(#${id})`}>
        <path ref={dough} fill={mx('a6', 84, 'sun')} />
        {BUBBLES.map(([x], i) => <circle key={x} ref={(n) => { holes.current[i] = n }} fill={mx('a6', 58, 'sun')} />)}
      </g>
      <path d="M12 118h106" stroke={v('on-accent')} strokeWidth="5" />
      <path d="M14 10h102q4 0 4 4v16q0 4-4 4H14q-4 0-4-4V14q0-4 4-4z" fill={v('on-accent')} />
      <path d="M26 50v96" stroke={v('a6')} strokeWidth="5" strokeLinecap="round" opacity=".5" />
    </svg>
  )
}

function Starter({ k }: { k: Kitchen }) {
  const level = rise(k.fed)
  const x = (h: number) => 8 + (h / 14) * 304
  const y = (h: number) => 78 - (rise(h) - 0.28) * 124
  const line = Array.from({ length: 57 }, (_, i) => `${i ? 'L' : 'M'}${x(i / 4).toFixed(1)} ${y(i / 4).toFixed(1)}`).join('')
  return (
    <div className="pb-5">
      <div className="rounded-b-[34px] bg-(--p-accent) px-5 pb-5 pt-12 text-(--p-on-accent)">
        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <h3 className={`text-[52px] ${HEAD}`}>Doris</h3>
            <p className="mt-2 text-[15px] leading-snug">Rye starter, four years old. {k.fed < 1 ? 'Just fed, and settling down.' : k.fed < 5 ? 'Waking up.' : k.fed < 8 ? 'At her peak. Use her now.' : 'Getting hungry.'}</p>
            <button type="button" onClick={k.feed} className="mt-auto h-12 self-start rounded-full bg-(--p-on-accent) px-5 text-[15px] font-[660] text-(--p-accent) hover:opacity-90">Feed Doris</button>
          </div>
          <Jar level={level} />
        </div>
      </div>
      <div className="px-5 pt-5">
        <div className="flex items-baseline justify-between"><h4 className={`text-[24px] ${HEAD}`}>Her day so far</h4><p className="text-[14px] text-(--p-muted)">Fed {k.fed < 1 ? 'just now' : `${k.fed} hours ago`}</p></div>
        <svg viewBox="0 0 320 112" className="mt-2 w-full" role="img" aria-label="Rise since feeding, peaking after six hours">
          <path d={`${line}L312 86H8z`} fill={mx('accent', 20, 'bg')} />
          <path d="M8 86h304" stroke={v('border')} />
          <motion.path d={line} fill="none" stroke={v('accent-ink')} strokeWidth="3" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: curve.surge }} />
          <g style={{ transform: `translate(${x(k.fed)}px, 0)`, transition: 'transform 1050ms var(--spring-heavy)' }}><path d="M0 86V4" stroke={v('text')} strokeWidth="1.500" /><circle style={{ cy: y(k.fed), transition: 'cy 1050ms var(--spring-heavy)' }} r="6.500" fill={v('text')} stroke={v('bg')} strokeWidth="3" /></g>
          {[0, 3, 6, 9, 12].map((h) => <text key={h} x={x(h)} y="105" fontSize="12" fill={v('muted')} textAnchor={h ? 'middle' : 'start'}>{h ? `${h} h` : 'Fed'}</text>)}
        </svg>
        <ul className="mt-2">
          {[['Remind me to feed her', 'Every 12 hours'], ['Slow down in the fridge', 'Once a week is enough'], ['Warn me at the peak', 'So the dough waits for no one']].map(([a, b]) => {
            const on = !!k.toggles[a!]
            return (
              <li key={a} className="border-t border-(--p-border)">
                <button type="button" role="switch" aria-checked={on} onClick={() => k.toggle(a!)} className="flex min-h-[62px] w-full items-center gap-4 text-left">
                  <span className="flex-1"><span className="block text-[16px] font-[600] leading-tight">{a}</span><span className="text-[14px] text-(--p-muted)">{b}</span></span>
                  <span className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors duration-200 ${on ? 'bg-(--p-primary)' : 'bg-[color-mix(in_oklab,var(--p-muted)_45%,var(--p-bg))]'}`}><span className={`absolute left-1 top-1 h-6 w-6 rounded-full transition-transform duration-[480ms] ease-(--spring-glide) ${on ? 'translate-x-5 bg-(--p-on-primary)' : 'bg-(--p-bg)'}`} /></span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

const TABS: [Screen, string, ReactNode][] = [
  ['today', 'Today', <path key="a" d="M3 14c0-5 4-8 9-8s9 3 9 8c0 3-1 4-3 4H6c-2 0-3-1-3-4zM8 7.500 10 11M12 6.500l2 3.500M16 7.500l1.500 3" />],
  ['recipes', 'Recipes', <path key="b" d="M12 6c-2-1.500-5-2-8-1.500V18c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V4.500c-3-.5-6 0-8 1.500zM12 6v13.500" />],
  ['starter', 'Starter', <path key="c" d="M7 3h10v3H7zM6 6h12c1 1 1.500 2 1.500 3.500V19q0 2-2 2h-11q-2 0-2-2V9.500C4.500 8 5 7 6 6zM5 13c2.500-1.500 4.500 1.500 7 0s4.500-1.500 7 0" />],
]

/** Screens sit side by side in tab order. The new one is thrown in from its own side and the old one sinks back as it leaves. */
const SWITCH = {
  from: (d: number) => ({ x: `${d * 104}%`, scale: 1, zIndex: 2 }),
  here: { x: '0%', scale: 1, zIndex: 1, filter: 'brightness(1)' },
  gone: (d: number) => ({ x: `${d * -34}%`, scale: 0.88, zIndex: 0, filter: 'brightness(.6)' }),
}
const indexOf = (s: Screen) => TABS.findIndex((t) => t[0] === s)

function Phone({ first, k, i, className = '' }: { first: Screen; k: Kitchen; i: number; className?: string }) {
  const [[screen, dir], show] = useState<[Screen, number]>([first, 1])
  const id = useId()
  const setScreen = (s: Screen) => s !== screen && show([s, Math.sign(indexOf(s) - indexOf(screen))])
  const [sheet, setSheet] = useState<number | null>(null)
  return (
    <motion.div initial={{ y: 420, rotate: [-7, 5, 9][i] }} animate={{ y: 0, rotate: 0 }} transition={{ ...spring.heavy, delay: cascade(i, 3, 0.2) }} className={`relative w-full max-w-[372px] rounded-[50px] bg-(--p-a1) p-[9px] shadow-[0_0_0_1px_color-mix(in_oklab,var(--p-a1)_60%,var(--p-a6)),0_28px_60px_-24px_rgb(0_0_0/.45)] ${className}`}>
      <div className="relative flex h-[780px] flex-col overflow-hidden rounded-[42px] bg-(--p-bg)">
        <div aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex h-11 items-center justify-between px-7 text-[14px] font-[680] ${screen === 'today' ? 'text-(--p-on-primary)' : screen === 'starter' ? 'text-(--p-on-accent)' : ''}`}>
          <span>7:42</span>
          <span className="flex items-center gap-1.5"><svg viewBox="0 0 18 12" width="18" fill="currentColor"><path d="M0 8h3v4H0zM5 5h3v7H5zM10 2.500h3V12h-3zM15 0h3v12h-3z" /></svg><svg viewBox="0 0 26 12" width="26"><rect x=".75" y=".75" width="21.500" height="10.500" rx="3" fill="none" stroke="currentColor" strokeWidth="1.500" /><rect x="3" y="3" width="13" height="6" rx="1.200" fill="currentColor" /><path d="M24 4v4q2-.5 2-2t-2-2z" fill="currentColor" /></svg></span>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-(--p-a1)">
          <AnimatePresence initial={false} custom={dir}>
            <motion.div key={screen} custom={dir} variants={SWITCH} initial="from" animate="here" exit="gone" transition={spring.glide} className="absolute inset-0 overflow-y-auto overscroll-contain bg-(--p-bg) [scrollbar-width:none]">
              {screen === 'today' && <Today k={k} open={setScreen} />}
              {screen === 'recipes' && <Recipes onPick={setSheet} />}
              {screen === 'starter' && <Starter k={k} />}
            </motion.div>
          </AnimatePresence>
        </div>
        <nav aria-label="Crumb" className="grid shrink-0 grid-cols-3 border-t border-(--p-border) bg-(--p-surface) pb-3 pt-1.5">
          {TABS.map(([key, label, icon]) => (
            <button key={key} type="button" aria-current={screen === key ? 'page' : undefined} onClick={() => { setScreen(key); setSheet(null) }} className={`relative grid h-[54px] place-items-center content-center gap-0.5 text-[12px] font-[620] ${screen === key ? 'text-(--p-primary-ink)' : 'text-(--p-muted) hover:text-(--p-text)'}`}>
              {screen === key && <motion.span layoutId={`${id}tab`} transition={spring.glide} className="absolute -top-2 h-[3px] w-10 rounded-full bg-(--p-primary-ink)" />}
              <motion.svg initial={false} animate={{ y: screen === key ? -2 : 0, scale: screen === key ? 1.1 : 1 }} transition={{ ...spring.snap, damping: 16 }} viewBox="0 0 24 24" width="25" fill={screen === key ? mx('primary', 26, 'surface') : 'none'} stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round">{icon}</motion.svg>{label}
            </button>
          ))}
        </nav>
        <AnimatePresence>{sheet !== null && <Sheet key={sheet} index={sheet} onClose={() => setSheet(null)} onStart={() => { k.start(sheet); setSheet(null); setScreen('today') }} />}</AnimatePresence>
      </div>
    </motion.div>
  )
}

export function MobilePreview({ roles }: { roles: Roles }) {
  const [s, set] = useState({ bake: 0, step: 2, left: 102, running: false, fed: 6, toggles: { 'Remind me to feed her': true, 'Warn me at the peak': true } as Record<string, boolean> })
  const go = (bake: number, step: number) => ({ bake, step, left: RECIPES[bake]!.steps[step]!.min })
  useEffect(() => {
    if (!s.running) return
    // One real second is one minute in the kitchen, so the timer visibly moves in a preview.
    const t = setInterval(() => set((p) => {
      if (p.left > 1) return { ...p, left: p.left - 1 }
      return p.step < RECIPES[p.bake]!.steps.length - 1 ? { ...p, ...go(p.bake, p.step + 1) } : { ...p, left: 0, running: false }
    }), 1000)
    return () => clearInterval(t)
  }, [s.running])
  const k: Kitchen = {
    ...s,
    start: (i) => set((p) => ({ ...p, ...go(i, 0), running: true })),
    go: (step) => set((p) => ({ ...p, ...go(p.bake, step) })),
    play: () => set((p) => ({ ...p, running: !p.running, ...(p.left === 0 && go(p.bake, 0)) })),
    feed: () => set((p) => ({ ...p, fed: 0 })),
    toggle: (key) => set((p) => ({ ...p, toggles: { ...p.toggles, [key]: !p.toggles[key] } })),
  }
  return (
    <Pv roles={roles} label="Mobile app preview: Crumb, a bread baking companion">
      <div className="flex min-h-full items-center justify-center gap-[clamp(20px,4cqi,72px)] overflow-hidden px-3 py-8 @3xl:px-8 @3xl:py-14" style={{ background: mx('land', 24, 'bg') }}>
        <Phone i={0} first="today" k={k} />
        <Phone i={1} first="recipes" k={k} className="hidden @3xl:block" />
        <Phone i={2} first="starter" k={k} className="hidden @6xl:block" />
      </div>
    </Pv>
  )
}
