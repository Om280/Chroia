import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { assignRoles, DashboardPreview, MobilePreview, PosterPreview, WebsitePreview } from '@/preview'
import { curve } from '@/lib/motion'
import { Kinetic } from '@/ui/Kinetic'
import { Segmented, Strip } from '@/ui/controls'
import { ingestImage } from '@/state/ingest'
import { toastError } from '@/ui/toast'
import { works, type Work } from './works'

const VIEWS = { website: WebsitePreview, mobile: MobilePreview, dashboard: DashboardPreview, poster: PosterPreview }
type View = keyof typeof VIEWS

/** The real preview templates from the Studio, recoloured live. */
export function Applied({ work, index, onPick }: { work: Work; index: number; onPick: (i: number) => void }) {
  const go = useNavigate()
  const [view, setView] = useState<View>('website')
  const roles = useMemo(() => assignRoles(work.colors.map((c, i) => ({ ...c, id: String(i), locked: false }))), [work])
  const Preview = VIEWS[view]
  const stage = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: stage, offset: ['start end', 'start 0.18'] })
  // The stage swings up from lying flat and locks upright as it reaches reading height.
  const rise = useSpring(useTransform(scrollYProgress, (v) => (reduced ? 1 : 1 - (1 - v) ** 2)), { stiffness: 130, damping: 21, mass: 0.9 })
  const rotateX = useTransform(rise, [0, 1], [38, 0])
  const scale = useTransform(rise, [0, 1], [0.78, 1])
  const open = async () => {
    try {
      const blob = await (await fetch(work.src)).blob()
      await ingestImage(new File([blob], `${work.title}.jpg`, { type: 'image/jpeg' }), go)
    } catch (e) { toastError(e) }
  }
  return (
    <section className="px-[var(--gutter)] pt-[clamp(96px,18vh,200px)]">
      <div className="flex flex-wrap items-end justify-between gap-8">
        <h2 className="display max-w-[13ch] text-[clamp(38px,6vw,104px)]"><Kinetic inView text="See it working before you commit" /></h2>
        <Segmented label="Preview" value={view} onChange={setView} className="w-full md:w-auto" options={[{ value: 'website', label: 'Website' }, { value: 'mobile', label: 'App' }, { value: 'dashboard', label: 'Dashboard' }, { value: 'poster', label: 'Poster' }]} />
      </div>
      <div ref={stage} className="mt-10 [perspective:1600px]">
        <motion.div style={{ rotateX, scale }} className="relative h-[min(82vh,860px)] origin-top overflow-hidden border border-line bg-surface">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={view} className="size-full" initial={{ y: '100%' }} animate={{ y: 0, scale: 1, transition: { duration: 0.85, ease: curve.surge } }} exit={{ scale: 0.9, y: '-14%', transition: { duration: 0.85, ease: curve.surge } }}>
              <Preview roles={roles} />
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </div>
      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-center">
        <div className="grid flex-1 grid-cols-2 gap-3 md:grid-cols-4" role="group" aria-label="Palette">
          {works.map((w, i) => (
            <button key={w.id} onClick={() => onPick(i)} aria-pressed={i === index} className="text-left">
              <Strip colors={w.colors} className={`h-12 outline-2 outline-offset-2 transition-[outline-color] duration-150 ${i === index ? 'outline-ink' : 'outline-transparent hover:outline-line'}`} />
              <span className={`mt-2.5 block truncate ${i === index ? 'font-[560]' : 'text-ink-2'}`}>{w.title}</span>
            </button>
          ))}
        </div>
        <button className="btn btn-solid btn-lg md:self-start" onClick={open}>Open in the Studio</button>
      </div>
    </section>
  )
}
