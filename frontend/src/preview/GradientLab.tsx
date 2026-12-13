import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointer, type ReactNode } from 'react'
import { create } from 'zustand'
import { clamp, readableOn } from '@/lib/color'
import { namePalette, nameColor } from '@/lib/names'
import { spring } from '@/lib/motion'
import { useStudio } from '@/state/studio'
import { Segmented, Slider } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { copy, toast } from '@/ui/toast'
import { Flow } from './flow'
import { background, MAX_STOPS, MIN_STOPS, presets, scatter, span, toCss, toSvg, type Ease, type Gradient, type Kind, type Space } from './gradient'
import { paintMesh, toPng } from './paint'
import { quiet, wipe } from './wave'

/* Kept outside the component so a gradient survives switching to another view and back. */
const useLab = create<{ g: Gradient | null; selected: string | null; seed: number; drift: boolean }>(() => ({ g: null, selected: null, seed: 0, drift: false }))
const patch = (p: Partial<Gradient>) => useLab.setState((s) => (s.g ? { g: { ...s.g, ...p } } : {}))
const key = () => Math.random().toString(36).slice(2, 9)
const SIZES = [['1920 × 1080', 1920, 1080], ['3840 × 2160', 3840, 2160], ['1080 × 1080', 1080, 1080], ['1080 × 1920', 1080, 1920], ['2400 × 3000', 2400, 3000]] as const

/** Keeps hold of a pointer from press to release. */
function follow(e: ReactPointer, on: (ev: PointerEvent) => void, end: (ev: PointerEvent) => void) {
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const off = (ev: PointerEvent) => {
    el.removeEventListener('pointermove', on); el.removeEventListener('pointerup', off); el.removeEventListener('pointercancel', off)
    end(ev)
  }
  el.addEventListener('pointermove', on)
  el.addEventListener('pointerup', off)
  el.addEventListener('pointercancel', off)
}
/** Reports a drag as a share of `box`. Let go while moving and it coasts on. */
function track(e: ReactPointer, box: HTMLElement, move: (x: number, y: number) => void, done?: () => void) {
  const r = box.getBoundingClientRect()
  const put = () => move(((x - r.left) / r.width) * 100, ((y - r.top) / r.height) * 100)
  let [x, y, vx, vy, at] = [e.clientX, e.clientY, 0, 0, e.timeStamp]
  follow(e, (ev) => {
    const dt = Math.max(1, ev.timeStamp - at)
    const k = Math.min(1, dt / 40)
    vx += ((ev.clientX - x) / dt - vx) * k
    vy += ((ev.clientY - y) / dt - vy) * k
    ;[x, y, at] = [ev.clientX, ev.clientY, ev.timeStamp]
    put()
  }, (ev) => {
    if (ev.type === 'pointerup' && ev.timeStamp - at < 60 && Math.hypot(vx, vy) > 0.5 && !quiet()) { x += vx * 75; y += vy * 75; put() }
    done?.()
  })
}
const arrows = (e: KeyboardEvent): [number, number] | null => {
  const k = e.shiftKey ? 10 : 1
  const d = ({ ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] } as Record<string, [number, number]>)[e.key]
  if (d) e.preventDefault()
  return d ?? null
}

type Parts = Record<'stage' | 'canvas' | 'bar' | 'dial' | 'centre', HTMLElement | null> & { items: Map<string, HTMLElement> }
/** Draws the moving gradient straight to the page, one frame at a time, and stops when everything has come to rest. */
function useEngine(g: Gradient, drift: boolean) {
  const parts = useRef<Parts>({ stage: null, canvas: null, bar: null, dial: null, centre: null, items: new Map() }).current
  const made = useRef<Flow>(null)
  const flow = (made.current ??= new Flow(g))
  const raf = useRef(0)
  const last = useRef(g)
  const [webgl, setWebgl] = useState(true)

  const draw = (view: Gradient) => {
    // An observer or a frame already queued can still arrive after the view has gone.
    const stage = parts.stage
    if (!stage) return
    const canvas = parts.canvas as HTMLCanvasElement
    const [w, h] = [stage.clientWidth, stage.clientHeight]
    if (view.kind === 'mesh') {
      const k = Math.min(devicePixelRatio || 1, 2)
      const [cw, ch] = [Math.round(w * k), Math.round(h * k)]
      if (cw && ch) {
        if (canvas.width !== cw || canvas.height !== ch) Object.assign(canvas, { width: cw, height: ch })
        const ok = paintMesh(canvas, view)
        if (!ok) stage.style.background = background(view).modern
        setWebgl(ok)
      }
    } else stage.style.background = background(view).modern
    const at = (el: HTMLElement | null | undefined, x: number, y: number) => { if (el) el.style.transform = `translate3d(${((clamp(x, 0, 100) * w) / 100).toFixed(1)}px,${((clamp(y, 0, 100) * h) / 100).toFixed(1)}px,0)` }
    at(parts.centre, view.cx, view.cy)
    if (view.kind === 'mesh') for (const p of view.points) at(parts.items.get(p.key), p.x, p.y)
    if (parts.bar) {
      const s = span(view)
      const bw = parts.bar.clientWidth
      parts.bar.style.background = background({ ...view, kind: 'linear', angle: 90, ...(s < 1 && { stops: [...view.stops.map((x) => ({ ...x, at: x.at * s })), { key: 'end', id: null, hex: [...view.stops].sort((a, b) => a.at - b.at)[0]!.hex, at: 100 }] }) }).modern
      for (const x of view.stops) { const el = parts.items.get(x.key); if (el) el.style.transform = `translate3d(${((x.at * s * bw) / 100).toFixed(1)}px,0,0)` }
    }
    if (parts.dial) parts.dial.style.transform = `rotate(${view.angle.toFixed(2)}deg)`
  }
  const run = () => {
    if (raf.current) return
    if (quiet()) return draw(flow.now(true))
    let then = 0
    const tick = (t: number) => {
      if (!parts.stage) return void (raf.current = 0)
      const rest = flow.step(Math.min(0.04, then ? (t - then) / 1000 : 1 / 60))
      then = t
      draw(flow.now(rest))
      raf.current = rest ? 0 : requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }

  useLayoutEffect(() => {
    const was = last.current
    last.current = g
    // A linear gradient has no in-between with a mesh, so a change of type is wiped across instead.
    if (was.kind !== g.kind && !quiet()) {
      const stage = parts.stage!
      const [width, bottom] = [stage.clientWidth, stage.clientHeight]
      const view = flow.now()
      let old: HTMLElement = document.createElement('div')
      if (was.kind === 'mesh' && webgl) {
        const gl = parts.canvas as HTMLCanvasElement
        paintMesh(gl, { ...view, kind: 'mesh' })
        const flat = Object.assign(document.createElement('canvas'), { width: gl.width, height: gl.height })
        flat.getContext('2d')?.drawImage(gl, 0, 0)
        old = flat
      } else old.style.background = background({ ...view, kind: was.kind }).modern
      Object.assign(old.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' })
      stage.querySelectorAll('[data-old]').forEach((n) => n.remove())
      old.dataset.old = ''
      stage.append(old)
      const bands = g.kind === 'mesh' ? g.points : g.stops
      wipe(stage, old, [bands[0]!.hex, bands.at(-1)!.hex], { width, top: 0, bottom })
    }
    flow.aim(g)
    flow.drift = drift
    draw(flow.now(quiet()))
    run()
  })
  useLayoutEffect(() => {
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => draw(flow.now(!raf.current)))
    o?.observe(parts.stage!)
    return () => { o?.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0 }
  }, [])
  return { parts, flow, webgl }
}
type Engine = ReturnType<typeof useEngine>
const item = ({ parts }: Engine, k: string) => (el: HTMLElement | null) => { if (el) parts.items.set(k, el); else parts.items.delete(k) }

function Dial({ value, engine, onChange }: { value: number; engine: Engine; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const angleAt = (x: number, y: number) => ((Math.atan2(x - 50, 50 - y) * 180) / Math.PI + 360) % 360
  const turn = (a: number) => onChange(((Math.round(a) % 360) + 360) % 360)
  const grab = (e: ReactPointer) => {
    const r = ref.current!.getBoundingClientRect()
    // A wheel keeps turning: what coasts is the angle, not the pointer.
    let [angle, speed, at] = [angleAt(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100), 0, e.timeStamp]
    turn(angle)
    follow(e, (ev) => {
      const next = angleAt(((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100)
      const dt = Math.max(1, ev.timeStamp - at)
      speed += ((((next - angle + 540) % 360) - 180) / dt - speed) * Math.min(1, dt / 40)
      ;[angle, at] = [next, ev.timeStamp]
      turn(angle)
    }, (ev) => { if (ev.type === 'pointerup' && ev.timeStamp - at < 60 && Math.abs(speed) > 0.15 && !quiet()) turn(angle + clamp(speed * 160, -150, 150)) })
  }
  return (
    <div className="flex items-center gap-4">
      <div ref={ref} role="slider" tabIndex={0} aria-label="Angle" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(value)} aria-valuetext={`${Math.round(value)} degrees`}
        className="relative h-16 w-16 shrink-0 cursor-grab touch-none rounded-full bg-sunken shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1px_var(--line-strong)] active:cursor-grabbing"
        onPointerDown={grab}
        onKeyDown={(e) => { const d = arrows(e); if (d) onChange((Math.round(value) + d[0] - d[1] + 360) % 360) }}>
        <span ref={(el) => { engine.parts.dial = el }} className="absolute inset-0"><span className="absolute left-1/2 top-1.5 h-[26px] w-0.5 -translate-x-1/2 rounded-full bg-ink" /><span className="absolute left-1/2 top-1 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-ink" /></span>
      </div>
      <label className="flex-1 text-ink-2">Angle<input type="number" className="field value mt-1" min={0} max={359} value={Math.round(value)} onChange={(e) => onChange((+e.target.value + 360) % 360)} /></label>
    </div>
  )
}

/** Round handle on the picture. White ring inside a dark one, so it shows on any colour. */
function Handle({ x, y, hex, label, on, place, hold, onMove, onSelect, onRemove }: { x: number; y: number; hex?: string; label: string; on?: boolean; place: (el: HTMLElement | null) => void; hold?: (on: boolean) => void; onMove: (x: number, y: number) => void; onSelect?: () => void; onRemove?: () => void }) {
  const put = (nx: number, ny: number) => onMove(clamp(Math.round(nx * 10) / 10, hex ? 0 : -20, hex ? 100 : 120), clamp(Math.round(ny * 10) / 10, hex ? 0 : -20, hex ? 100 : 120))
  return (
    <button ref={place} type="button" aria-label={`${label}, ${Math.round(x)}% across, ${Math.round(y)}% down. Arrow keys move it.`} aria-pressed={on} onFocus={onSelect}
      onPointerDown={(e) => { onSelect?.(); hold?.(true); track(e, e.currentTarget.parentElement!, put, () => hold?.(false)) }}
      onKeyDown={(e) => { const d = arrows(e); if (d) put(x + d[0], y + d[1]); if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) { e.preventDefault(); onRemove() } }}
      className="group absolute -left-[22px] -top-[22px] z-10 grid h-11 w-11 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing">
      <span className={`grid place-items-center rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgb(0_0_0/.55),0_2px_8px_rgb(0_0_0/.3)] transition-transform duration-[420ms] ease-(--spring-glide) group-active:scale-150 h-6 w-6 ${on ? 'scale-[1.32]' : ''}`} style={{ background: hex }}>{!hex && <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/.55)]" />}</span>
    </button>
  )
}

const NOISE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="m"><feTurbulence type="fractalNoise" baseFrequency=".82" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="2.6" intercept="-.8"/><feFuncG type="linear" slope="2.6" intercept="-.8"/><feFuncB type="linear" slope="2.6" intercept="-.8"/><feFuncA type="discrete" tableValues="1"/></feComponentTransfer></filter><rect width="220" height="220" filter="url(#m)"/></svg>')}")`

function Stage({ g, engine, selected, select, remove, name }: { g: Gradient; engine: Engine; selected: string | null; select: (k: string | null) => void; remove: (k: string) => void; name: (hex: string, id: string | null) => string }) {
  const mesh = g.kind === 'mesh'
  return (
    <div ref={(el) => { engine.parts.stage = el }} className="relative h-full w-full overflow-hidden" onPointerDown={(e) => e.target === e.currentTarget && select(null)}>
      <canvas ref={(el) => { engine.parts.canvas = el }} hidden={!mesh || !engine.webgl} className="pointer-events-none absolute inset-0 h-full w-full" />
      {g.grain > 0 && <div className="pointer-events-none absolute inset-0 z-[2] mix-blend-overlay" style={{ backgroundImage: NOISE, opacity: g.grain / 130 }} />}
      {mesh && g.points.map((p) => <Handle key={p.key} place={item(engine, p.key)} hold={(on) => { engine.flow.held = on ? p.key : null }} x={p.x} y={p.y} hex={p.hex} label={name(p.hex, p.id)} on={selected === p.key} onSelect={() => select(p.key)} onRemove={() => remove(p.key)} onMove={(x, y) => patch({ points: useLab.getState().g!.points.map((q) => (q.key === p.key ? { ...q, x, y } : q)) })} />)}
      {(g.kind === 'radial' || g.kind === 'conic') && <Handle place={(el) => { engine.parts.centre = el }} x={g.cx} y={g.cy} label="Centre" onMove={(cx, cy) => patch({ cx, cy })} />}
    </div>
  )
}

function StopBar({ g, engine, selected, select, remove, name, addAt }: { g: Gradient; engine: Engine; selected: string | null; select: (k: string | null) => void; remove: (k: string) => void; name: (hex: string, id: string | null) => string; addAt: (at: number) => void }) {
  const s = span(g)
  const move = (k: string, at: number) => patch({ stops: useLab.getState().g!.stops.map((x) => (x.key === k ? { ...x, at: clamp(Math.round(at * 10) / 10, 0, 100) } : x)) })
  return (
    <div className="px-[var(--gutter)] py-4">
      <div ref={(el) => { engine.parts.bar = el }} className="relative mx-3 h-9 cursor-copy" title="Click to add a stop"
        onClick={(e) => { if (e.target !== e.currentTarget) return; const r = e.currentTarget.getBoundingClientRect(); addAt(clamp((((e.clientX - r.left) / r.width) * 100) / s, 0, 100)) }}>
        {g.stops.map((x) => (
          <button key={x.key} ref={item(engine, x.key)} type="button" role="slider" aria-label={`${name(x.hex, x.id)} stop`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x.at)} aria-valuetext={`${Math.round(x.at)}%`} onFocus={() => select(x.key)}
            onPointerDown={(e) => { select(x.key); track(e, engine.parts.bar!, (px) => move(x.key, px / s)) }}
            onKeyDown={(e) => { const d = arrows(e); if (d) move(x.key, x.at + d[0] - d[1]); if (e.key === 'Home') move(x.key, 0); if (e.key === 'End') move(x.key, 100); if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(x.key) } }}
            className="group absolute -left-4 -top-2.5 grid h-14 w-8 cursor-ew-resize touch-none place-items-center focus-visible:z-10" style={{ zIndex: selected === x.key ? 5 : 1 }}>
            <span className={`h-11 w-[18px] rounded-[2px] border-2 border-white shadow-[0_0_0_1.5px_rgb(0_0_0/.55),0_2px_6px_rgb(0_0_0/.3)] transition-transform duration-[420ms] ease-(--spring-glide) group-active:scale-y-[1.36] ${selected === x.key ? 'scale-y-[1.24]' : ''}`} style={{ background: x.hex }} />
          </button>
        ))}
      </div>
    </div>
  )
}

const Group = ({ title, children, side }: { title: string; children: ReactNode; side?: ReactNode }) => (
  <div className="border-t border-line px-5 py-4"><div className="mb-3 flex min-h-6 items-center justify-between"><h3 className="font-[560]">{title}</h3>{side}</div>{children}</div>
)

function save(blob: Blob, filename: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

export function GradientLab() {
  const colors = useStudio((s) => s.colors)
  const title = useStudio((s) => s.title)
  const { g: stored, selected, seed, drift } = useLab()
  const reduced = useReducedMotion()
  const [size, setSize] = useState(0)
  const [busy, setBusy] = useState(false)
  const names = useMemo(() => namePalette(colors), [colors])
  const looks = useMemo(() => presets(colors), [colors])

  // Stops follow their palette colour, so editing the palette recolours the gradient.
  const g = useMemo(() => {
    const hex = <T extends { id: string | null; hex: string }>(x: T): T => ({ ...x, hex: colors.find((c) => c.id === x.id)?.hex ?? x.hex })
    const base = stored ?? looks[0]!.g
    return { ...base, stops: base.stops.map(hex), points: base.points.map(hex) }
  }, [stored, colors, looks])
  useEffect(() => { if (!stored) useLab.setState({ g: looks[0]!.g }) }, [stored, looks])

  const engine = useEngine(g, drift && !reduced)
  const name = (hex: string, id: string | null) => { const i = colors.findIndex((c) => c.id === id); return i >= 0 ? names[i]! : nameColor(hex) }
  const select = (k: string | null) => useLab.setState({ selected: k })
  const mesh = g.kind === 'mesh'
  const items = mesh ? g.points : g.stops
  const current = items.find((x) => x.key === selected) ?? null
  const spare = () => [...colors].sort((a, b) => items.filter((x) => x.id === a.id).length - items.filter((x) => x.id === b.id).length)[0]!
  const addAt = (at: number) => {
    if (g.stops.length >= MAX_STOPS) return toast(`A gradient can have up to ${MAX_STOPS} stops`)
    const c = spare()
    const k = key()
    patch({ stops: [...g.stops, { key: k, id: c.id, hex: c.hex, at: Math.round(at * 10) / 10 }] })
    select(k)
  }
  const add = () => {
    if (!mesh) {
      // Into the widest space between neighbours.
      const at = g.stops.map((s) => s.at).sort((a, b) => a - b)
      const gaps = [0, ...at, 100].slice(1).map((b, i) => ({ mid: ((at[i - 1] ?? 0) + b) / 2, w: b - (at[i - 1] ?? 0) }))
      return addAt(gaps.sort((a, b) => b.w - a.w)[0]!.mid)
    }
    if (g.points.length >= MAX_STOPS) return toast(`A mesh can have up to ${MAX_STOPS} points`)
    const c = spare()
    const k = key()
    patch({ points: [...g.points, { ...scatter([c], g.points.length * 0.7 + 0.4)[0]!, key: k }] })
    select(k)
  }
  const remove = (k: string) => {
    if (items.length <= MIN_STOPS) return toast(`Keep at least ${MIN_STOPS} ${mesh ? 'points' : 'stops'}`)
    if (mesh) patch({ points: g.points.filter((x) => x.key !== k) })
    else patch({ stops: g.stops.filter((x) => x.key !== k) })
    select(null)
  }
  const recolour = (id: string, hex: string) => {
    if (mesh) patch({ points: g.points.map((x) => (x.key === selected ? { ...x, id, hex } : x)) })
    else patch({ stops: g.stops.map((x) => (x.key === selected ? { ...x, id, hex } : x)) })
  }
  const [label, w, h] = SIZES[size]!
  const file = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'palette'}-${g.kind}-${w}x${h}`
  const png = async () => {
    setBusy(true)
    try {
      save(await toPng(drift && mesh ? engine.flow.now() : g, w, h), `${file}.png`)
      toast(`Exported ${label} PNG`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The picture could not be made. Try a smaller size.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="@container h-full bg-bg">
      <div className="scroll-thin flex h-full flex-col overflow-y-auto @4xl:flex-row @4xl:overflow-hidden">
        <div className="flex min-w-0 shrink-0 flex-col @4xl:h-full @4xl:flex-1">
          <div className="h-[56dvh] min-h-[320px] @4xl:h-auto @4xl:min-h-0 @4xl:flex-1"><Stage g={g} engine={engine} selected={selected} select={select} remove={remove} name={name} /></div>
          {!mesh && <StopBar g={g} engine={engine} selected={selected} select={select} remove={remove} name={name} addAt={addAt} />}
          <div className="scroll-thin flex shrink-0 gap-px overflow-x-auto border-t border-line" role="group" aria-label="Starting points from this palette">
            {looks.map((p) => (
              <motion.button key={p.name} type="button" initial="rest" whileHover="near" whileTap="held" onClick={() => { useLab.setState({ g: p.g, selected: null }) }} className="group min-w-[104px] flex-1 text-left focus-visible:-outline-offset-2">
                <span className="block h-14 overflow-hidden"><motion.span variants={{ near: { scale: 1.16 }, held: { scale: 0.96 } }} transition={spring.snap} className="relative block h-full" style={{ background: background(p.g).modern }}>{p.g.grain > 0 && <span className="absolute inset-0 mix-blend-overlay" style={{ backgroundImage: NOISE, opacity: p.g.grain / 130 }} />}</motion.span></span>
                <span className="block truncate px-2.5 py-2 text-[13px] text-ink-2 group-hover:text-ink">{p.name}</span>
              </motion.button>
            ))}
          </div>
        </div>

        <aside aria-label="Gradient settings" className="scroll-thin shrink-0 border-t border-line bg-surface @4xl:h-full @4xl:w-[308px] @4xl:overflow-y-auto @4xl:border-l @4xl:border-t-0">
          <div className="px-5 pb-4 pt-4"><Segmented<Kind> label="Type" value={g.kind} onChange={(kind) => { patch({ kind }); select(null) }} options={[{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }, { value: 'conic', label: 'Conic' }, { value: 'mesh', label: 'Mesh' }]} className="[&>button]:px-1" /></div>

          <Group title={mesh ? 'Points' : 'Stops'} side={<div className="flex items-center gap-1"><button type="button" className="btn btn-quiet btn-icon !h-8 !w-8" aria-label={`Remove a ${mesh ? 'point' : 'stop'}`} disabled={items.length <= MIN_STOPS} onClick={() => remove(selected && current ? selected : items.at(-1)!.key)}><svg viewBox="0 0 16 16" width="16" stroke="currentColor" strokeWidth="1.500" aria-hidden><path d="M3 8h10" /></svg></button><output className="value w-6 text-center">{items.length}</output><button type="button" className="btn btn-quiet btn-icon !h-8 !w-8" aria-label={`Add a ${mesh ? 'point' : 'stop'}`} disabled={items.length >= MAX_STOPS} onClick={add}><Icon name="plus" /></button></div>}>
            {current ? (
              <>
                <div className="grid grid-cols-6" role="group" aria-label={`Colour of the selected ${mesh ? 'point' : 'stop'}`}>
                  {colors.map((c, i) => <button key={c.id} type="button" aria-pressed={current.id === c.id} aria-label={names[i]} title={names[i]} onClick={() => recolour(c.id, c.hex)} className="tint grid aspect-square place-items-center focus-visible:relative focus-visible:z-10" style={{ background: c.hex, color: readableOn(c.hex) }}>{current.id === c.id && <Icon name="check" />}</button>)}
                </div>
                <div className="mt-2 flex items-center justify-between"><span className="truncate text-ink-2">{name(current.hex, current.id)}{'at' in current && `, ${Math.round(current.at)}%`}</span><button type="button" className="btn btn-quiet !px-2.5" disabled={items.length <= MIN_STOPS} onClick={() => remove(current.key)}>Remove</button></div>
              </>
            ) : <p className="text-ink-2">{mesh ? 'Drag the points on the picture. Select one to change its colour.' : 'Select a stop on the bar to change its colour, or click the bar to add one.'}</p>}
          </Group>

          {(g.kind === 'linear' || g.kind === 'conic') && <Group title="Direction"><Dial value={g.angle} engine={engine} onChange={(angle) => patch({ angle })} /></Group>}
          {(g.kind === 'radial' || g.kind === 'conic') && (
            <Group title="Centre" side={<button type="button" className="btn btn-quiet !h-8 !px-2.5" disabled={g.cx === 50 && g.cy === 50} onClick={() => patch({ cx: 50, cy: 50 })}>Middle</button>}>
              <p className="text-ink-2">Drag the ring on the picture. <span className="value text-ink">{Math.round(g.cx)}%, {Math.round(g.cy)}%</span></p>
              {g.kind === 'conic' && !g.hard && <label className="mt-2 flex min-h-9 items-center gap-2.5"><input type="checkbox" className="h-4 w-4 accent-(--ink)" checked={g.join} onChange={(e) => patch({ join: e.target.checked })} />Blend the end back to the start</label>}
            </Group>
          )}

          {mesh ? (
            <Group title="Blend" side={<button type="button" className="btn btn-quiet !h-8 !px-2.5" onClick={() => { useLab.setState({ seed: seed + 1 }); patch({ points: scatter(g.points.map((p) => ({ id: p.id ?? '', hex: p.hex, weight: 1 })), seed + 1) }) }}><Icon name="refresh" size={14} />Rearrange</button>}>
              <Slider label="Softness" min={0} max={100} value={g.soft} onChange={(soft) => patch({ soft })} />
              <Slider label="Flow" min={0} max={100} value={g.warp} onChange={(warp) => patch({ warp })} />
              {!reduced && <label className="mt-2 flex min-h-9 items-center gap-2.5"><input type="checkbox" className="h-4 w-4 accent-(--ink)" checked={drift} onChange={(e) => useLab.setState({ drift: e.target.checked })} />Animate</label>}
            </Group>
          ) : (
            <Group title="Blend">
              <div className="grid gap-2.5">
                <Segmented label="Edges" value={g.hard ? 'hard' : 'smooth'} onChange={(v) => patch({ hard: v === 'hard' })} options={[{ value: 'smooth', label: 'Smooth' }, { value: 'hard', label: 'Hard edges' }]} />
                {!g.hard && <>
                  <Segmented<Space> label="Colour space" value={g.space} onChange={(space) => patch({ space })} options={[{ value: 'oklab', label: 'OKLab' }, { value: 'oklch', label: 'OKLCH' }, { value: 'srgb', label: 'sRGB' }]} />
                  {g.space === 'oklch' && <Segmented label="Way round the hue wheel" value={g.hue} onChange={(hue) => patch({ hue })} options={[{ value: 'shorter', label: 'Short way' }, { value: 'longer', label: 'Long way' }]} />}
                  <p className="text-[13px] text-ink-2">{g.space === 'oklab' ? 'Even steps, no grey middle.' : g.space === 'oklch' ? 'Keeps colours vivid by travelling round the hue wheel.' : 'How most design tools blend. Middles can go dull.'}</p>
                  <label className="flex items-center justify-between gap-3 text-ink-2">Easing<select className="field !w-[150px]" value={g.ease} onChange={(e) => patch({ ease: e.target.value as Ease })}><option value="linear">Even</option><option value="smooth">Ease both ends</option><option value="in">Slow start</option><option value="out">Slow finish</option></select></label>
                </>}
              </div>
            </Group>
          )}
          <div className="px-5 pb-4"><Slider label="Grain" min={0} max={100} value={g.grain} onChange={(grain) => patch({ grain })} /></div>

          <Group title="Use it">
            <div className="flex gap-2"><button type="button" className="btn btn-solid flex-1" onClick={() => copy(toCss(g), 'CSS')}><Icon name="copy" />Copy CSS</button>{(g.kind === 'linear' || g.kind === 'radial') && <button type="button" className="btn" onClick={() => { save(new Blob([toSvg(g, w, h)], { type: 'image/svg+xml' }), `${file}.svg`); toast('Exported SVG') }}>Export SVG</button>}</div>
            <div className="mt-2 flex gap-2"><select aria-label="Picture size" className="field min-w-0 flex-1" value={size} onChange={(e) => setSize(+e.target.value)}>{SIZES.map(([l], i) => <option key={l} value={i}>{l}</option>)}</select><button type="button" className="btn" disabled={busy} onClick={png}>{busy ? 'Exporting' : 'Export PNG'}</button></div>
            <p className="mt-3 text-[13px] text-ink-2">{mesh ? 'The PNG is exact. The CSS is a close version made of layered circles.' : g.grain > 0 ? 'Grain is added to the PNG only.' : 'The CSS includes a line for older browsers.'}</p>
          </Group>
        </aside>
      </div>
    </div>
  )
}
