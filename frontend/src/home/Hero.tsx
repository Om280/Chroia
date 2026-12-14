import { animate, motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Composer } from '@/gl/Composer'
import { cascade, curve, spring, useMagnet } from '@/lib/motion'
import { Kinetic } from '@/ui/Kinetic'
import { clamp, readableOn } from '@/lib/color'
import { nameColor, namePalette } from '@/lib/names'
import { ACCEPT, ingestImage } from '@/state/ingest'
import { works, type Work } from './works'

/** Load: colours compose into the picture. Scroll: the picture resolves back into its colours. */
export function Hero({ work, index, onPick }: { work: Work; index: number; onPick: (i: number) => void }) {
  const go = useNavigate()
  const reduced = useReducedMotion()
  const section = useRef<HTMLElement>(null)
  const loupe = useRef<HTMLDivElement>(null)
  const loupeText = useRef<HTMLSpanElement>(null)
  const progress = useRef(1)
  const intro = useRef(1)
  const [bands, setBands] = useState<number[]>([])
  const [resolved, setResolved] = useState(false)

  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.6 })
  const scrolled = useTransform(smooth, [0.06, 0.74], [0, 1])
  useMotionValueEvent(scrolled, 'change', (v) => {
    progress.current = Math.max(intro.current, v)
    setResolved(v > 0.965)
  })
  const titleY = useTransform(smooth, [0, 0.26], ['0%', '-70%'])
  const titleOpacity = useTransform(smooth, [0.04, 0.22], [1, 0])

  const playing = useRef<{ stop: () => void } | null>(null)
  const onReady = useCallback(() => {
    playing.current?.stop()
    if (reduced) {
      intro.current = 0
      progress.current = clamp(scrolled.get())
      return
    }
    playing.current = animate(1, 0, {
      duration: 2.6, delay: 0.1, ease: curve.surge,
      onUpdate: (v) => { intro.current = v; progress.current = Math.max(v, scrolled.get()) },
    })
  }, [reduced, scrolled])
  useEffect(() => () => playing.current?.stop(), [])

  const lx = useSpring(0, { stiffness: 420, damping: 30, mass: 0.7 })
  const ly = useSpring(0, { stiffness: 420, damping: 30, mass: 0.7 })
  const onSample = useCallback((s: { hex: string; x: number; y: number } | null) => {
    const el = loupe.current
    if (!el) return
    el.style.opacity = s ? '1' : '0'
    if (!s) { delete el.dataset.on; return }
    if (el.dataset.on) { lx.set(s.x); ly.set(s.y) } else { lx.jump(s.x); ly.jump(s.y); el.dataset.on = '1' }
    ;(el.firstElementChild as HTMLElement).style.background = s.hex
    loupeText.current!.textContent = `${nameColor(s.hex)}  ${s.hex.toUpperCase()}`
  }, [lx, ly])

  const names = namePalette(work.colors)
  return (
    <section ref={section} className={reduced ? 'relative' : 'relative h-[290vh]'}>
      <div className="sticky top-0 h-dvh min-h-[560px] overflow-hidden bg-[#141414] text-white">
        <Composer key={work.src} src={work.src} colors={work.colors.map((c) => c.hex)} progress={progress} focus={work.focus} className="absolute inset-0" alt={`${work.title} by ${work.artist}`} onReady={onReady} onBands={setBands} onSample={onSample} />
        <motion.div style={{ opacity: titleOpacity }} className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/.78),rgb(0_0_0/.35)_34%,transparent_62%),linear-gradient(to_bottom,rgb(0_0_0/.5),transparent_16%)]" />

        <motion.div ref={loupe} style={{ x: lx, y: ly }} aria-hidden className="pointer-events-none absolute left-0 top-0 z-10 hidden opacity-0 transition-opacity duration-200 md:block">
          <span className="absolute size-[76px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_rgb(0_0_0/.35),0_6px_24px_rgb(0_0_0/.35)] transition-[background-color] duration-150" />
          <span ref={loupeText} className="value absolute left-12 top-5 whitespace-pre bg-white px-2 py-1 text-[#141414]" />
        </motion.div>

        <motion.div style={{ y: titleY, opacity: titleOpacity }} className="absolute inset-x-0 bottom-0 px-[var(--gutter)] pb-[clamp(24px,4vh,44px)]" inert={resolved}>
          <h1 className="display text-[clamp(54px,10.3vw,230px)] md:whitespace-nowrap"><Kinetic text="Colour, Composed." delay={reduced ? 0 : 1.1} span={0.5} /></h1>
          <motion.div initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.heavy, delay: reduced ? 0 : 1.75 }}>
            <div className="mt-[clamp(20px,3vh,36px)] flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
              <p className="max-w-[31ch] text-[clamp(17px,1.35vw,22px)] font-[480] leading-[1.35]">Turn an image, a board or a feeling into a colour system you can use.</p>
              <div className="flex flex-wrap gap-2.5">
                <Magnet><label className="btn btn-lg !bg-white !text-[#141414] !shadow-none hover:!bg-white/85 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white">
                  Open an image
                  <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { void ingestImage(e.target.files?.[0], go); e.target.value = '' }} />
                </label></Magnet>
                <Magnet><Link to="/mood" className="btn btn-lg !bg-black/45 !text-white !shadow-[inset_0_0_0_1px_rgb(255_255_255/.5)] hover:!bg-black/70">Describe a mood</Link></Magnet>
                <Magnet><Link to="/inspiration" className="btn btn-lg !bg-black/45 !text-white !shadow-[inset_0_0_0_1px_rgb(255_255_255/.5)] hover:!bg-black/70">Browse boards</Link></Magnet>
              </div>
            </div>
          </motion.div>
        </motion.div>

        <motion.div style={{ opacity: titleOpacity }} className="absolute right-[var(--gutter)] top-[calc(var(--nav-h)+12px)] grid grid-cols-4 gap-1.5 sm:flex" inert={resolved} role="group" aria-label="Choose a picture">
          {works.map((w, i) => (
            <button key={w.id} onClick={() => onPick(i)} aria-pressed={i === index} aria-label={`${w.title}, ${w.artist}`} title={`${w.title}, ${w.artist}`} className={`size-11 overflow-hidden transition-[outline-color,opacity] duration-150 outline-2 outline-offset-2 ${i === index ? 'outline-white' : 'opacity-80 outline-transparent hover:opacity-100'}`}>
              <img src={w.src.replace('.jpg', '-s.jpg')} alt="" className="size-full object-cover" />
            </button>
          ))}
        </motion.div>

        <div className={`absolute inset-0 transition-opacity duration-300 ${resolved ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!resolved}>
          {work.colors.map((c, i) => {
            const from = bands[i - 1] ?? 0
            const width = (bands[i] ?? 0) - from
            return (
              <div key={c.hex} className="absolute inset-y-0" style={{ left: `${from * 100}%`, width: `${width * 100}%`, background: c.hex, color: readableOn(c.hex) }}>
                {width > 0.035 && (
                  <motion.div initial={false} animate={resolved ? { y: 0, opacity: 1 } : { y: width < 0.16 ? -50 : 50, opacity: 0 }} transition={{ ...spring.heavy, delay: resolved ? cascade(i, work.colors.length, 0.3) : 0 }} className={`absolute bottom-[clamp(24px,4vh,44px)] whitespace-nowrap ${width < 0.16 ? 'left-1/2 -translate-x-1/2 rotate-180 [writing-mode:vertical-rl]' : 'left-3 md:left-4'}`}>
                    <p className="title text-[clamp(16px,1.7vw,28px)]">{names[i]}</p>
                    <p className="value mt-1">{c.hex.toUpperCase()}  {Math.round(width * 100)}%</p>
                  </motion.div>
                )}
              </div>
            )
          })}
          <p className="title absolute left-[var(--gutter)] top-[calc(var(--nav-h)+28px)] max-w-[14ch] text-[clamp(32px,4.6vw,76px)]" style={{ color: readableOn(work.colors[0]!.hex) }}>The same picture, sorted.</p>
        </div>
      </div>
    </section>
  )
}

function Magnet({ children }: { children: ReactNode }) {
  const magnet = useMagnet()
  return <motion.span className="inline-flex" {...magnet}>{children}</motion.span>
}
