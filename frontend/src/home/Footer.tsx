import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Pigment } from '@/gl/Pigment'
import { works } from './works'

/** The name's own paint: deep blue to sky, then pale gold to bronze. Neighbours blend, so the pale gold keeps blue and gold from meeting as green. */
const BLUE_GOLD = [
  { hex: '#14306E', weight: 0.2 }, { hex: '#1F56B0', weight: 0.24 }, { hex: '#6FA3E0', weight: 0.14 },
  { hex: '#F6E3B0', weight: 0.08 }, { hex: '#E2AC3F', weight: 0.22 }, { hex: '#A86F1A', weight: 0.12 },
]

/** Paint moves behind a black sheet; the wordmark is cut out of it. Letters open along the width axis with spring weight. */
export function Footer() {
  const word = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    const el = word.current!
    const letters = [...el.children] as HTMLElement[]
    const pos = letters.map(() => 100)
    const vel = letters.map(() => 0)
    let target = letters.map(() => 100)
    let raf = 0
    let last = 0
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      let energy = 0
      letters.forEach((l, i) => {
        vel[i]! += ((target[i]! - pos[i]!) * 190 - vel[i]! * 13) * dt
        pos[i]! += vel[i]! * dt
        energy += Math.abs(vel[i]!) + Math.abs(target[i]! - pos[i]!)
        l.style.fontStretch = `${Math.max(75, Math.min(125, pos[i]!)).toFixed(1)}%`
      })
      raf = energy > 0.4 ? requestAnimationFrame(tick) : 0
    }
    const aim = (t: number[]) => { target = t; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick) } }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const at = ((e.clientX - r.left) / r.width) * letters.length - 0.5
      aim(letters.map((_, i) => 75 + 50 * Math.exp(-((i - at) ** 2) / 2.2)))
    }
    const leave = () => aim(letters.map(() => 100))
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [])
  return (
    <footer className="bg-black text-white">
      <div className="relative isolate overflow-hidden">
        <Pigment colors={BLUE_GOLD} detail={0.85} scale={2.1} speed={2.2} className="absolute inset-x-0 bottom-0 top-[14vh] h-[calc(100%-14vh)] w-full" />
        <p ref={word} aria-hidden className="relative flex select-none justify-between bg-black px-[var(--gutter)] pb-[3vh] pt-[14vh] text-[clamp(84px,26vw,560px)] font-[760] leading-[0.82] tracking-[-0.05em] text-white mix-blend-multiply">
          {[...'Chroia'].map((l, i) => <span key={i}>{l}</span>)}
        </p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-8 px-[var(--gutter)] pb-8 pt-[5vh]">
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-[16px]">
          {[['/mood', 'Mood'], ['/inspiration', 'Inspiration'], ['/studio', 'Studio'], ['/dna', 'DNA'], ['/library', 'Library']].map(([to, l]) => <Link key={to} to={to!} className="py-2 underline-offset-4 hover:underline">{l}</Link>)}
          <a href="https://github.com/Om280/Chroia/blob/main/PRIVACY.md" target="_blank" rel="noreferrer" className="py-2 underline-offset-4 hover:underline">Privacy</a>
        </nav>
        <p className="max-w-[70ch] text-[13px] leading-[1.5] text-white/70">
          Pictures from The Met’s open access collection (CC0): {works.map((w, i) => <span key={w.id}>{i > 0 && ', '}<a href={w.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">{w.title}</a> by {w.artist}</span>)}.
        </p>
      </div>
    </footer>
  )
}
