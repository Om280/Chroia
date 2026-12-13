import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { clamp, format, hexToOklch, maxChroma, oklchToHex, oklchToRgb, readableOn, shiftTemperature, type LCH } from '@/lib/color'
import { namePalette } from '@/lib/names'
import { endGesture, endGestureOnBlur, useStudio, type StudioColor } from '@/state/studio'
import { Segmented, Slider } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { copy } from '@/ui/toast'
import { Analysis } from './Analysis'
import { Harmony } from './Harmony'
import { holdLive, holdLiveKeys, readColour, removeColour, useSelected } from './util'

type Tab = 'colour' | 'harmony' | 'analysis'
const TABS = [{ value: 'colour', label: 'Colour' }, { value: 'harmony', label: 'Harmony' }, { value: 'analysis', label: 'Analysis' }] as const

export function Inspector() {
  const [tab, setTab] = useState<Tab>('colour')
  const color = useSelected()
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pb-3 pt-3"><Segmented label="Inspector" value={tab} options={TABS} onChange={setTab} /></div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
        {tab === 'colour' ? <ColourTab key={color.id} color={color} /> : tab === 'harmony' ? <Harmony /> : <Analysis />}
      </div>
    </div>
  )
}

const C_MAX = 0.33
const stops = (n: number, at: (t: number) => string) => `linear-gradient(to right, ${Array.from({ length: n + 1 }, (_, i) => at(i / n)).join(',')})`

function ColourTab({ color }: { color: StudioColor }) {
  const { update } = useStudio.getState()
  const { hex, id } = color
  /* The working colour lives here, not in the hex, so hue and chroma survive a trip through grey, black or the gamut edge.
     It is only re-read when the hex changes somewhere else (undo, regenerate, typing). */
  // A ref, because React may render the store's new hex before a queued setState and would then take it for an outside edit.
  const work = useRef({ lch: hexToOklch(hex), hex, base: hex, warmth: 0 })
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  if (work.current.hex !== hex) {
    const lch = hexToOklch(hex)
    work.current = { lch: lch[1] < 0.002 ? [lch[0], lch[1], work.current.lch[2]] : lch, hex, base: hex, warmth: 0 }
  }
  const now = work.current
  const [L, C, H] = now.lch
  const edge = useMemo(() => maxChroma(L, H), [L, H])
  const c = Math.min(C, edge)

  const set = (lch: LCH, gesture: string) => {
    const next = oklchToHex(...lch)
    work.current = { lch, hex: next, base: next, warmth: 0 }
    rerender()
    update(id, { hex: next }, `${gesture}:${id}`)
  }
  /** Always measured from the colour as it was before warming, so going back to 0 gives it back exactly. */
  const warm = (warmth: number) => {
    const next = warmth === 0 ? now.base : shiftTemperature(now.base, warmth)
    work.current = { lch: hexToOklch(next), hex: next, base: now.base, warmth }
    rerender()
    update(id, { hex: next }, `warmth:${id}`)
  }
  const tracks = useMemo(() => ({
    hue: stops(24, (t) => oklchToHex(L, C, t * 360)),
    chroma: `${stops(8, (t) => oklchToHex(L, t * edge, H))} 0 0 / ${(edge / C_MAX) * 100}% 100% no-repeat, repeating-linear-gradient(135deg, var(--line) 0 1px, var(--sunken) 1px 5px)`,
    light: stops(16, (t) => oklchToHex(t, C, H)),
  }), [L, C, H, edge])
  const warmth = useMemo(() => stops(10, (t) => shiftTemperature(now.base, t * 2 - 1)), [now.base])

  return (
    <div onPointerDownCapture={holdLive} onKeyDownCapture={holdLiveKeys}>
      <Heading color={color} />
      <Plane L={L} c={c} H={H} hex={hex} onChange={(l, ch) => set([l, ch, H], 'plane')} />
      <div className="mt-4 space-y-2">
        <Slider label="Hue" value={H} min={0} max={360} step={0.5} onChange={(h) => set([L, C, h % 360], 'hue')} track={tracks.hue} thumb={hex} format={(v) => `${v.toFixed(1)}°`} />
        <Slider label="Saturation" value={c} min={0} max={C_MAX} step={0.001} onChange={(v) => set([L, Math.min(v, edge), H], 'chroma')} track={tracks.chroma} thumb={hex} format={(v) => `${v.toFixed(3)} chroma`} />
        <Slider label="Brightness" value={L * 100} min={0} max={100} step={0.1} onChange={(v) => set([v / 100, C, H], 'light')} track={tracks.light} thumb={hex} format={(v) => `${v.toFixed(1)}% lightness`} />
        <Slider label="Temperature" value={now.warmth} min={-1} max={1} step={0.02} onChange={warm} track={warmth} thumb={hex} format={(v) => (v === 0 ? 'as it was' : `${Math.round(Math.abs(v) * 100)}% ${v > 0 ? 'warmer' : 'cooler'}`)} />
      </div>
      <Values color={color} />
    </div>
  )
}

/** Text field that keeps its own draft while it has focus. `commit` returns false to reject. */
function Draft({ value, commit, label, className, invalid }: { value: string; commit: (v: string) => boolean; label: string; className: string; invalid: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const done = (el: HTMLInputElement) => {
    if (draft === null) return
    if (draft.trim() === value || commit(draft)) { setDraft(null); setBad(false) } else { setBad(true); el.select() }
  }
  return (
    <>
      <input
        aria-label={label} aria-invalid={bad} className={className} value={draft ?? value} spellCheck={false} autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setDraft(e.target.value); setBad(false) }}
        onBlur={() => { if (draft !== null) { if (draft.trim() !== value) commit(draft); setDraft(null); setBad(false) } }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done(e.currentTarget)
          if (e.key === 'Escape') { setDraft(null); setBad(false) }
        }}
      />
      {bad && <span role="alert" className="col-span-full pb-1 text-[12px] text-ink-2">{invalid}</span>}
    </>
  )
}

interface EyeDropperCtor { new (): { open: () => Promise<{ sRGBHex: string }> } }
function Heading({ color }: { color: StudioColor }) {
  const colors = useStudio((s) => s.colors)
  const { update } = useStudio.getState()
  const name = useMemo(() => namePalette(colors)[colors.findIndex((c) => c.id === color.id)] ?? '', [colors, color.id])
  const Dropper = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
  const pick = async () => {
    try {
      const { sRGBHex } = await new Dropper!().open()
      const hex = readColour(sRGBHex)
      if (hex) update(color.id, { hex })
    } catch { /* closed without picking */ }
  }
  return (
    <div className="mb-3 flex items-center">
      <Draft label="Colour name" value={name} invalid="" commit={(v) => { update(color.id, { name: v.trim().slice(0, 60) || null }); return true }} className="title -ml-1.5 mr-1 h-9 min-w-0 flex-1 rounded-[3px] bg-transparent px-1.5 text-[19px] outline-none hover:bg-sunken focus:bg-sunken" />
      {color.name && !color.auto && <button className="btn btn-quiet btn-icon" aria-label="Use the automatic name" title="Use the automatic name" onClick={() => update(color.id, { name: null })}><Icon name="undo" /></button>}
      {Dropper && <button className="btn btn-quiet btn-icon" aria-label="Pick a colour from the screen" title="Pick from the screen" onClick={pick}><Icon name="dropper" /></button>}
      <button className={`btn btn-icon ${color.locked ? 'btn-solid' : 'btn-quiet'}`} aria-pressed={color.locked} aria-label={color.locked ? 'Unlock this colour' : 'Lock this colour'} title={color.locked ? 'Unlock (L)' : 'Lock (L)'} onClick={() => update(color.id, { locked: !color.locked })}><Icon name={color.locked ? 'lock' : 'unlock'} /></button>
      <button className="btn btn-quiet btn-icon -mr-2" aria-label="Remove this colour" title="Remove (Delete)" onClick={() => removeColour(color.id)}><Icon name="trash" /></button>
    </div>
  )
}

function Values({ color }: { color: StudioColor }) {
  const { update } = useStudio.getState()
  const row = 'group/row grid min-h-9 w-full grid-cols-[52px_1fr_auto] items-center gap-x-2 border-b border-line text-left pointer-coarse:min-h-11'
  const hex = format.hex(color.hex)
  return (
    <div className="mt-5 border-t border-line">
      <div className={row}>
        <span className="text-ink-2">HEX</span>
        <Draft label="HEX value" value={hex} className="value -mx-1.5 h-7 min-w-0 rounded-[2px] bg-transparent px-1.5 text-[12px] outline-none hover:bg-sunken focus:bg-sunken focus:shadow-[inset_0_0_0_1.5px_var(--ink)]"
          invalid="That isn’t a colour. Try #E2582D or rgb(226 88 45)."
          commit={(v) => { const read = readColour(v); if (read && read !== color.hex) update(color.id, { hex: read }); return !!read }} />
        <button className="btn btn-quiet btn-icon -mr-2 !h-8 !w-8" aria-label={`Copy ${hex}`} onClick={() => copy(hex, hex)}><Icon name="copy" /></button>
      </div>
      {(['rgb', 'hsl', 'oklch'] as const).map((f) => {
        const v = format[f](color.hex)
        return (
          <button key={f} className={row} onClick={() => copy(v, v)} aria-label={`Copy ${v}`}>
            <span className="text-ink-2">{f.toUpperCase()}</span>
            <span className="value truncate text-[12px]">{v}</span>
            <Icon name="copy" className="text-ink-3 group-hover/row:text-ink" />
          </button>
        )
      })}
    </div>
  )
}

/** The gamut edge for drawing. Near black the test is too tolerant to trace, so the edge runs straight to the corner. */
const edgeAt = (l: number, h: number) => (l < 0.12 ? (maxChroma(0.12, h) * l) / 0.12 : maxChroma(l, h))
const W = 112
const ROWS = 72
/** Chroma runs left to right, lightness bottom to top, at the current hue. Everything past the line is a colour screens can't show. */
function Plane({ L, c, H, hex, onChange }: { L: number; c: number; H: number; hex: string; onChange: (L: number, c: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shape = useMemo(() => Array.from({ length: 61 }, (_, i) => `${((edgeAt(1 - i / 60, H) / C_MAX) * 100).toFixed(2)} ${(i / 60) * 100}`).join(' L'), [H])
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(W, ROWS)
    for (let y = 0; y < ROWS; y++) {
      const l = 1 - y / (ROWS - 1)
      const max = edgeAt(l, H)
      let rgb = oklchToRgb(l, 0, H)
      for (let x = 0; x < W; x++) {
        const ch = (x / (W - 1)) * C_MAX
        // Past the edge the last colour repeats, so scaling the canvas up doesn't blur the boundary.
        if (ch <= max) rgb = oklchToRgb(l, ch, H)
        const at = (y * W + x) * 4
        img.data[at] = rgb[0]
        img.data[at + 1] = rgb[1]
        img.data[at + 2] = rgb[2]
        img.data[at + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }, [H])

  const at = (e: ReactPointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const l = clamp(1 - (e.clientY - box.top) / box.height)
    onChange(l, clamp(((e.clientX - box.left) / box.width) * C_MAX, 0, maxChroma(l, H)))
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const k = e.shiftKey ? 5 : 1
    const d = ({ ArrowRight: [0, 0.004], ArrowLeft: [0, -0.004], ArrowUp: [0.01, 0], ArrowDown: [-0.01, 0] } as Record<string, [number, number]>)[e.key]
    if (!d) return
    e.preventDefault()
    const l = clamp(L + d[0] * k)
    onChange(l, clamp(c + d[1] * k, 0, maxChroma(l, H)))
  }
  return (
    <div
      role="slider" tabIndex={0} aria-label="Brightness and saturation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(L * 100)} aria-valuetext={`Lightness ${Math.round(L * 100)}%, chroma ${c.toFixed(3)}`}
      className="relative h-[200px] cursor-crosshair touch-none select-none overflow-hidden max-lg:h-[168px]"
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); at(e) }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e) }}
      onLostPointerCapture={endGesture} onBlur={endGestureOnBlur} onKeyDown={onKeyDown}
    >
      <canvas ref={canvas} width={W} height={ROWS} className="absolute inset-0 size-full" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <path d={`M${shape} L100 100 L100 0Z`} style={{ fill: 'var(--sunken)' }} />
        <path d={`M${shape}`} fill="none" vectorEffect="non-scaling-stroke" style={{ stroke: 'var(--line-strong)' }} />
      </svg>
      <span className="pointer-events-none absolute bottom-2 right-2.5 text-[12px] text-ink-3">Outside sRGB</span>
      <span className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_1px_rgb(0_0_0/.35)]" style={{ left: `${(c / C_MAX) * 100}%`, top: `${(1 - L) * 100}%`, background: hex, borderColor: readableOn(hex) === '#ffffff' ? '#fff' : '#141414' }} />
    </div>
  )
}
