import { oklabDistance } from '@/lib/color'
import type { Roles } from './roles'

/* A palette change sweeps through a preview: a copy of the old picture lies on top, and a fast edge of paint
   wipes it away. The live preview underneath is never remounted, so its state and scroll position stay. */
const MS = 980
const ROWS = 44
const FRAMES = 22

/** Big changes get the wave. One role moving, or a colour being dragged, only eases. */
export function isSweep(a: Roles, b: Roles): boolean {
  const moved = (['bg', 'surface', 'text', 'primary', 'accent'] as const).filter((k) => oklabDistance(a[k], b[k]) > 0.05)
  return moved.includes('bg') || moved.length > 1
}
export const quiet = () => typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches

/** Copies the preview as it looks now. Call before its colours change. */
export function keepOld(el: HTMLElement): HTMLElement | null {
  if (quiet() || document.hidden || typeof el.animate !== 'function' || 'live' in document.documentElement.dataset || el.closest('[inert],[data-covered]')) return null
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[data-old]').forEach((n) => n.remove())
  // Gradients and clips resolve their colours where they are defined, so the copy needs its own.
  copy.querySelectorAll('[id]').forEach((n) => { n.id += '-old' })
  for (const n of copy.querySelectorAll('[clip-path],[fill^="url"],[stroke^="url"]'))
    for (const name of ['clip-path', 'fill', 'stroke']) {
      const v = n.getAttribute(name)
      if (v?.startsWith('url(')) n.setAttribute(name, v.replace(/#([^)"']+)/, '#$1-old'))
    }
  const live = el.querySelectorAll<HTMLSelectElement | HTMLInputElement>('select,input')
  copy.querySelectorAll<HTMLSelectElement | HTMLInputElement>('select,input').forEach((n, i) => { if (live[i]) n.value = live[i].value })
  const tops = [...el.querySelectorAll('[class*="overflow-"]')].filter((n) => !n.closest('[data-old]')).map((n) => [n.scrollTop, n.scrollLeft] as const)
  copy.classList.add('pv-old')
  copy.dataset.old = ''
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  Object.assign(copy.style, { position: 'absolute', inset: '0', minHeight: '0', pointerEvents: 'none', zIndex: '60' })
  ;(copy as HTMLElement & { tops?: typeof tops }).tops = tops
  return copy
}

interface Area { width: number; top: number; bottom: number }
/** Slow to gather, quick through the middle, long brake: `curve.surge` as a function. */
const surge = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2)

/** Wipes `copy`, already lying on top of `host`, away from left to right with two bands of paint behind the edge. */
export function wipe(host: HTMLElement, copy: HTMLElement, bands: readonly [string, string], { width, top, bottom }: Area) {
  const swell = Math.min(150, width * 0.16)
  const lean = Math.min(260, width * 0.24)
  // The edge leans with its speed and ripples along its height, so it reads as something thick being pushed.
  const edge = (t: number) => {
    const p = surge(Math.max(0, Math.min(1, t)))
    const speed = Math.sin(Math.PI * p)
    return Array.from({ length: ROWS + 1 }, (_, i) => {
      const v = i / ROWS
      const x = -swell - lean + p * (width + 2 * (swell + lean)) + lean * (0.5 - v) * speed + swell * speed * (Math.sin(v * 5.2 + p * 5) * 0.62 + Math.sin(v * 11 - p * 7) * 0.28)
      return [x, top + v * (bottom - top)] as const
    })
  }
  const px = (pts: (readonly [number, number])[]) => pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')
  const times = Array.from({ length: FRAMES + 1 }, (_, i) => i / FRAMES)
  const run = (node: HTMLElement, shape: (t: number) => string) => node.animate(times.map((t) => ({ clipPath: `polygon(${shape(t)})` })), { duration: MS, fill: 'both' })
  const far = width + 900
  const layers: HTMLElement[] = [copy]
  const anims = [run(copy, (t) => `${px(edge(t))},${px([[far, bottom], [far, top]])}`)]
  // Two bands of the new colours ride just behind the edge and thin out as it slows.
  for (const [color, from, to] of [[bands[0], 0.034, 0.062], [bands[1], 0, 0.034]] as const) {
    const band = Object.assign(document.createElement('div'), { ariaHidden: 'true' })
    band.dataset.old = ''
    Object.assign(band.style, { position: 'absolute', inset: '0', background: color, pointerEvents: 'none', zIndex: copy.style.zIndex })
    host.append(band)
    layers.push(band)
    anims.push(run(band, (t) => `${px(edge(t - from))},${px([...edge(t - to)].reverse())}`))
  }
  const end = () => layers.forEach((l) => l.remove())
  // The bands trail the edge, so at the end they are still on screen for a moment: let them run out.
  anims.at(-1)!.finished.then(end, end)
}

export function sweep(el: HTMLElement, copy: HTMLElement, roles: Roles) {
  const r = el.getBoundingClientRect()
  let [top, bottom] = [Math.max(0, r.top), Math.min(innerHeight, r.bottom)]
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === 'visible') continue
    const q = p.getBoundingClientRect()
    ;[top, bottom] = [Math.max(top, q.top), Math.min(bottom, q.bottom)]
  }
  if (bottom - top < 40) return
  el.append(copy)
  const tops = (copy as HTMLElement & { tops?: (readonly [number, number])[] }).tops ?? []
  copy.querySelectorAll('[class*="overflow-"]').forEach((n, i) => { const t = tops[i]; if (t && (t[0] || t[1])) { n.scrollTop = t[0]; n.scrollLeft = t[1] } })
  el.classList.add('pv-cut')
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('pv-cut')))
  wipe(el, copy, [roles.accent, roles.primary], { width: r.width, top: top - r.top, bottom: bottom - r.top })
  // Never stack more than two old pictures, however fast the palettes change.
  const copies = el.querySelectorAll<HTMLElement>(':scope > .pv-old')
  if (copies.length > 2) copies[0]!.remove()
}
