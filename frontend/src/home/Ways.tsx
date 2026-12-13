import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Pigment } from '@/gl/Pigment'
import { api } from '@/lib/api'
import { mixOklab, readableOn } from '@/lib/color'
import { curve } from '@/lib/motion'
import type { VibePreset } from '@/lib/types'
import { ACCEPT, ingestImage } from '@/state/ingest'
import { Icon } from '@/ui/Icon'
import { Kinetic } from '@/ui/Kinetic'
import type { Work } from './works'

export function Ways({ work }: { work: Work }) {
  return (
    <section data-nav-solid className="overflow-hidden bg-bg pt-[clamp(72px,12vh,140px)]">
      <h2 className="display max-w-[15ch] px-[var(--gutter)] text-[clamp(38px,6vw,104px)]"><Kinetic inView text="Start from what you already love" /></h2>
      <div className="mt-[clamp(36px,7vh,80px)] flex flex-col md:h-[min(84vh,820px)] md:flex-row">
        <Panel depth={60}><ImageWay work={work} /></Panel>
        <Panel depth={190}><MoodWay work={work} /></Panel>
        <Panel depth={340}><BoardWay /></Panel>
      </div>
    </section>
  )
}

/** Each panel climbs in from its own depth, so the three arrive at different speeds and lock together. */
function Panel({ children, depth }: { children: ReactNode; depth: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.25'] })
  const y = useSpring(useTransform(scrollYProgress, [0, 1], [reduced ? 0 : depth, 0]), { stiffness: 140, damping: 22, mass: 0.8 })
  return (
    <div ref={ref} className="group relative min-w-0 flex-1 transition-[flex-grow] duration-700 ease-[cubic-bezier(.16,1,.3,1)] md:hover:flex-[1.55] md:focus-within:flex-[1.55]">
      <motion.div style={{ y }} className="h-full">{children}</motion.div>
    </div>
  )
}

const shell = 'relative flex h-full min-h-[440px] flex-col justify-between overflow-hidden'
const Caption = ({ title, children }: { title: string; children: string }) => (
  <div className="relative p-5 md:p-7">
    <h3 className="title flex items-center gap-3 text-[clamp(26px,2.5vw,42px)]">{title}<Icon name="arrow" size={26} className="transition-transform duration-500 ease-[cubic-bezier(.34,1.56,.64,1)] group-hover:translate-x-3" /></h3>
    <p className="mt-2 max-w-[34ch] text-[16px] leading-[1.4]">{children}</p>
  </div>
)

function ImageWay({ work }: { work: Work }) {
  const go = useNavigate()
  return (
    <label className={`${shell} cursor-pointer bg-sunken has-focus-visible:outline-4 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ink`}>
      <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { void ingestImage(e.target.files?.[0], go); e.target.value = '' }} />
      <Caption title="An image">Drop, paste or choose a photograph, a painting or a screenshot. CHROIA measures it and proposes five readings.</Caption>
      <div className="relative h-72 overflow-hidden md:h-[62%]">
        <img src={work.src} alt="" className="absolute inset-0 size-full object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.07]" style={{ objectPosition: `${work.focus[0] * 100}% ${work.focus[1] * 100}%` }} />
        {/* The picture's colours rise out of it, one after another. */}
        <div className="absolute inset-x-0 bottom-0 flex h-[46%] items-end">
          {work.colors.map((c, i) => (
            <span key={i} className="tint block h-full origin-bottom scale-y-[.3] transition-[transform,background-color] duration-[900ms] ease-[cubic-bezier(.3,1.35,.5,1)] group-hover:scale-y-100" style={{ background: c.hex, flex: `${Math.max(c.weight, 0.06)} 0 0`, marginRight: -0.5, transitionDelay: `${Math.round(180 * Math.sqrt(i / work.colors.length))}ms` }} />
          ))}
        </div>
      </div>
    </label>
  )
}

function MoodWay({ work }: { work: Work }) {
  const reduced = useReducedMotion()
  const [presets, setPresets] = useState<VibePreset[]>([])
  const [i, setI] = useState(0)
  useEffect(() => { api.presets().then(setPresets, () => {}) }, [])
  useEffect(() => {
    if (reduced || presets.length < 2) return
    const t = setInterval(() => setI((n) => (n + 1) % presets.length), 5200)
    return () => clearInterval(t)
  }, [presets, reduced])
  const p = presets[i]
  const colors = p ? p.preview.map((hex) => ({ hex })) : work.colors
  const base = colors[0]!.hex
  const ink = readableOn(base)
  const ground = mixOklab(base, ink === '#ffffff' ? '#000000' : '#ffffff', 0.35)
  return (
    <Link to={p ? `/mood?text=${encodeURIComponent(p.text)}` : '/mood'} className={`${shell} transition-colors duration-700 focus-visible:-outline-offset-4`} style={{ color: ink }}>
      <Pigment colors={colors} ground={ground} calm={0.82} scale={1.15} className="absolute inset-0 size-full" />
      <span className="absolute inset-0" style={{ background: `linear-gradient(to bottom, ${ground}e6, ${ground}00 34%, ${ground}00 46%, ${ground}eb 82%)` }} />
      <Caption title="A feeling">Write the atmosphere in your own words and get palettes that say the same thing.</Caption>
      <div className="title relative grid min-h-[6em] items-end p-5 text-[clamp(24px,2.3vw,40px)] md:p-7">
        <AnimatePresence initial={false}>
          {p && (
            <motion.p key={p.id} className="[grid-area:1/1]" initial={{ opacity: 0, y: 46 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.95, ease: curve.land, delay: 0.22 } }} exit={{ opacity: 0, y: -36, transition: { duration: 0.34, ease: curve.launch } }}>
              {p.text.replace(/\.$/, '')}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </Link>
  )
}

const COLUMNS = [[0, 3, 6, 1], [1, 4, 7, 2], [2, 5, 8, 0]]
function BoardWay() {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollY, scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const rush = useSpring(useTransform(useVelocity(scrollY), [-2600, 2600], [-70, 70]), { stiffness: 120, damping: 18 })
  const a = useTransform(() => -60 - scrollYProgress.get() * 190 - rush.get())
  const b = useTransform(() => -260 + scrollYProgress.get() * 210 + rush.get())
  const c = useTransform(() => -90 - scrollYProgress.get() * 120 - rush.get() * 1.5)
  return (
    <Link to="/inspiration" className={`${shell} bg-[#141414] text-white focus-visible:-outline-offset-4`}>
      <Caption title="A board">Connect Pinterest, pick Pins or a whole board, and compose one palette from all of them together.</Caption>
      <div ref={ref} className="relative h-80 overflow-hidden [perspective:900px] md:h-[64%]">
        <div className="absolute -inset-x-6 -top-10 flex origin-top gap-2 transition-transform duration-[1200ms] ease-[cubic-bezier(.16,1,.3,1)] [transform:rotateX(24deg)_rotateZ(-7deg)_scale(1.12)] group-hover:[transform:rotateX(0deg)_rotateZ(0deg)_scale(1.02)]">
          {COLUMNS.map((col, k) => (
            <motion.div key={k} style={{ y: [a, b, c][k] }} className="flex flex-1 flex-col gap-2 will-change-transform">
              {col.map((n, j) => <img key={j} src={`/works/tile-${n}.jpg`} alt="" loading="lazy" className="w-full" />)}
            </motion.div>
          ))}
        </div>
      </div>
    </Link>
  )
}
