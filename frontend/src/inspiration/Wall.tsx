import { motion, useAnimationFrame, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from 'framer-motion'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { cascade, spring } from '@/lib/motion'

const RATIOS = ['3/4', '1/1', '4/5', '5/4', '2/3']
const columnsIn = (w: number) => (w < 640 ? 4 : w < 1100 ? 6 : 8)

/** The boards' own pictures as a wall with depth. Its columns drift at their own speed and scrolling throws them. Decoration: the boards below hold the same pictures.
    `gap` parts it in the middle by that many pixels, and straightens it so both edges stand upright. `hung`: the pictures are already up instead of rising. */
export function Wall({ urls, gap = 0, hung, className = 'relative min-h-0 flex-1' }: { urls: string[]; gap?: number; hung?: boolean; className?: string }) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref)
  const [count, setCount] = useState(() => columnsIn(window.innerWidth))
  const columns = useRef<(HTMLDivElement | null)[]>([])
  const at = useRef<number[]>([])
  const { scrollY } = useScroll()
  const thrown = useSpring(useVelocity(scrollY), { stiffness: 90, damping: 18, mass: 0.9 })
  const heavy = { stiffness: 46, damping: 13, mass: 1.5 }
  const px = useSpring(useMotionValue(0), heavy)
  const py = useSpring(useMotionValue(0), heavy)
  const rotateZ = useSpring(useMotionValue(3), heavy)
  const rotateY = useTransform(px, (v) => -13 + v * 12)
  const rotateX = useTransform([py, thrown], ([y, v]: number[]) => 15 - y! * 9 + Math.max(-9, Math.min(9, v! * 0.004)))

  useEffect(() => {
    const on = () => setCount(columnsIn(window.innerWidth))
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useEffect(() => {
    // These pointer positions cancel the resting tilt.
    const upright = [[px, 13 / 12, 0], [py, 1.1, 0], [rotateZ, 0, 3]] as const
    upright.forEach(([v, parted, rest]) => v[reduced ? 'jump' : 'set'](gap ? parted : rest))
  }, [gap, reduced, px, py, rotateZ])
  useAnimationFrame((_, delta) => {
    if (!seen || reduced) return
    const dt = Math.min(0.05, delta / 1000)
    columns.current.forEach((el, i) => {
      // Half of a column repeats the other half, so it can wrap without a seam.
      const half = el ? el.offsetHeight / 2 : 0
      if (!el || !half) return
      const drift = (i % 2 ? 1 : -1) * (15 + ((i * 7) % 5) * 5) - thrown.get() * (0.14 + ((i * 3) % 4) * 0.07)
      at.current[i] = ((((at.current[i] ?? -half * ((i * 0.37) % 1)) + drift * dt) % half) - half) % half
      el.style.transform = `translate3d(0, ${at.current[i]}px, 0)`
    })
  })
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced || gap || e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    px.set((e.clientX - r.left) / r.width - 0.5)
    py.set((e.clientY - r.top) / r.height - 0.5)
  }
  return (
    <div ref={ref} aria-hidden className={`overflow-hidden [perspective:1100px] ${className}`} onPointerMove={move} onPointerLeave={() => { px.set(0); py.set(0) }}>
      <motion.div className="absolute -inset-x-[9%] -inset-y-[16%] flex gap-2.5 [transform-style:preserve-3d] md:gap-3.5" style={{ rotateX, rotateY, rotateZ }}>
        {urls.length > 0 && Array.from({ length: count }, (_, c) => {
          const n = Math.max(4, Math.ceil(urls.length / count) + 2)
          const set = Array.from({ length: n }, (_, k) => urls[(c * 3 + k * count + k) % urls.length]!)
          return (
            <motion.div key={c} className="min-w-0 flex-1" style={{ z: [-50, -8, 34, 62, 30, -12, -48, -80][c % 8] }} initial={reduced ? false : { y: hung ? 0 : '130%', x: 0 }} animate={{ y: 0, x: (c < count / 2 ? -gap : gap) / 2 }} transition={{ ...spring.heavy, stiffness: 60, delay: cascade(c, count, 0.4), x: { ...spring.heavy, stiffness: 60, delay: gap ? 0.45 : 0 } }}>
              <div ref={(el) => { columns.current[c] = el }} className="bg-bg shadow-[0_0_0_10px_var(--bg)] md:shadow-[0_0_0_14px_var(--bg)] will-change-transform">
                {[...set, ...set].map((u, k) => <img key={k} src={u} alt="" draggable={false} decoding="async" className="mb-2.5 w-full bg-sunken object-cover md:mb-3.5" style={{ aspectRatio: RATIOS[((k % n) + c) % RATIOS.length] }} />)}
              </div>
            </motion.div>
          )
        })}
      </motion.div>
    </div>
  )
}

/** The wall over a whole window, parted around its content. On a phone it lifts instead and leaves a strip above. `shut` closes it over the content. */
export function Parting({ urls, hung, shut, middle, children }: { urls: string[]; hung?: boolean; shut?: boolean; middle?: boolean; children: ReactNode }) {
  const [w, setW] = useState(window.innerWidth)
  useEffect(() => {
    const on = () => setW(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const phone = w < 640
  return (
    <div className="scroll-thin absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain">
      {urls.length > 0 && (
        <motion.div className={`pointer-events-none top-0 z-10 h-dvh ${phone ? `${shut ? 'fixed' : 'absolute'} inset-x-0 bg-bg` : 'sticky mb-[-100dvh]'}`} initial={{ y: '0%' }} animate={{ y: phone && !shut ? '-84%' : '0%' }} transition={{ ...spring.heavy, stiffness: 60, delay: shut ? 0 : 0.45 }}>
          <Wall urls={urls} hung={hung} gap={phone || shut ? 0 : Math.min(w * 0.84, 940)} className="absolute inset-0" />
        </motion.div>
      )}
      <div className={`relative mx-auto flex min-h-full w-full max-w-[860px] flex-col px-[var(--gutter)] pb-10 sm:w-[78%] sm:px-0 ${middle ? 'justify-center' : 'sm:justify-center sm:pt-10'} ${phone && urls.length && !middle ? 'pt-[calc(16dvh+24px)]' : 'pt-6'}`}>{children}</div>
    </div>
  )
}
