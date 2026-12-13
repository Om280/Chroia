import { animate, AnimatePresence, motion, Reorder, useDragControls, useMotionValue, useMotionValueEvent, usePresence, useReducedMotion, useSpring, useTransform, useVelocity } from 'framer-motion'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { clamp, format, readableOn } from '@/lib/color'
import { cascade, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import { useIngest } from '@/state/ingest'
import { endGesture, MAX_COLORS, useStudio, type StudioColor } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { copy } from '@/ui/toast'
import { Paint } from './Paint'
import { holdLive, removeColour, useHover, useSelected } from './util'
import { useFollow, useWave, waveDelay } from './wave'

const MIN_SHARE = 0.03
/** full: the stage. compact: bands beside the inspector or picture. slim: the strip above another workspace. */
export type Mode = 'full' | 'compact' | 'slim'
const FLOOR = { wide: { full: 64, compact: 64, slim: 44 }, narrow: { full: 60, compact: 34, slim: 44 } }

/** The palette as paint: columns on a wide screen, bands on a narrow one. The same elements serve every workspace, so
    switching is one move. */
export function Columns({ wide, mode = 'full', onPick }: { wide: boolean; mode?: Mode; onPick?: () => void }) {
  const { colors, reorder, busy } = useStudio()
  const names = useMemo(() => namePalette(colors), [colors])
  const current = useSelected()
  const [held, setHeld] = useState(false)
  const group = useRef<HTMLUListElement>(null)
  const across = wide || mode === 'slim'
  // What can move a column. Without it every tick of a colour slider measures the whole page again.
  const frame = `${colors.map((c) => c.id + c.weight)}${mode}${held}`
  // Columns there from the start rise together; ones added later open from their seam.
  const opened = useRef(false)
  useEffect(() => { opened.current = true }, [])
  return (
    <Reorder.Group
      ref={group} as="ul" axis={across ? 'x' : 'y'} values={colors} onReorder={reorder} aria-label="Palette" aria-busy={busy}
      className={`flex h-full min-h-0 min-w-0 overflow-hidden ${across ? 'scroll-thin flex-row overflow-x-auto' : 'scroll-thin flex-col overflow-y-auto'}`}
      onPointerOver={(e) => {
        // A seam keeps whatever was hovered, or the column would breathe away from the hand reaching for it.
        const el = e.target as Element
        if (e.pointerType !== 'touch' && !el.closest('[data-seam]')) useHover.setState({ id: el.closest<HTMLElement>('[data-col]')?.dataset.col ?? null })
      }}
      onPointerLeave={() => useHover.setState({ id: null })}
    >
      <AnimatePresence>
        {colors.map((c, i) => (
          <Column
            key={c.id} color={c} name={names[i]!} next={colors[i + 1]} nextName={names[i + 1]} index={i} count={colors.length} group={group} frame={frame}
            across={across} wide={wide} mode={mode} rises={!opened.current} selected={c.id === current.id} held={held} setHeld={setHeld} onPick={onPick}
          />
        ))}
      </AnimatePresence>
    </Reorder.Group>
  )
}

interface ColumnProps {
  frame: string
  color: StudioColor; name: string; next?: StudioColor; nextName?: string; index: number; count: number; group: RefObject<HTMLUListElement | null>
  across: boolean; wide: boolean; mode: Mode; rises: boolean; selected: boolean; held: boolean; setHeld: (v: boolean) => void; onPick?: () => void
}
/** Memoised because a slider drag changes one colour sixty times a second and every column carries a dozen springs. */
const Column = memo(function Column({ color, name, next, nextName, index, count, group, frame, across, wide, mode, rises, selected, held, setHeld, onPick }: ColumnProps) {
  const { select, update } = useStudio.getState()
  const reduced = useReducedMotion()
  const drag = useDragControls()
  const [here, leave] = usePresence()
  const hovered = useHover((s) => s.id === color.id)
  const item = useRef<HTMLLIElement>(null)
  const tab = selected ? 0 : -1
  const hex = format.hex(color.hex)
  const slim = mode === 'slim'
  const full = mode === 'full'

  /* Width: share of the stage, plus a breath when hovered. `open` runs 0 to 1 as a colour is added and back as it goes. */
  const share = Math.max(color.weight * 100, slim ? 8 : 0)
  const target = here ? share + (hovered && wide && full && !held ? 3.5 : 0) : 0
  const grow = useMotionValue(rises ? target : 0)
  const open = useMotionValue(rises ? 1 : 0)
  useFollow(grow, target, spring.glide)
  useEffect(() => {
    const run = animate(open, here ? 1 : 0, { ...(reduced ? { duration: 0.01 } : spring.glide), onComplete: () => { if (!here) leave?.() } })
    return () => run.stop()
  }, [here, leave, open, reduced])
  const flexGrow = useTransform(grow, (v) => Math.max(v, 0))
  // Written by hand: the motion item doesn't pass a moving min-width on while it is leaving.
  const least = () => { const el = item.current; if (el) el.style[across ? 'minWidth' : 'minHeight'] = `${clamp(open.get()) * FLOOR[wide ? 'wide' : 'narrow'][mode]}px`; if (el) el.style[across ? 'minHeight' : 'minWidth'] = '' }
  useLayoutEffect(least)
  useMotionValueEvent(open, 'change', least)
  // A function, not a range: ranges onto opacity may run off the main thread and `least` would then see no steps.
  const shows = useTransform(open, (v) => clamp(v * 2 - 1))

  /* Arrival: up from the floor, one after another and faster each time. The picture's own transition already lands in place. */
  const [arrives] = useState(() => rises && !reduced && useIngest.getState().stage === 'idle')
  const rise = useMotionValue(arrives ? 1 : 0)
  useEffect(() => {
    const run = animate(rise, 0, { ...spring.heavy, delay: arrives ? cascade(index, count, 0.42) : 0 })
    return () => run.stop()
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const riseY = useTransform(rise, (v) => (across ? `${v * 100}%` : '0%'))

  /* Dragging: the paint leans and stretches with the speed of the hand, then swings back. */
  const along = useMotionValue(0)
  const speed = useSpring(useVelocity(along), { stiffness: 260, damping: 13, mass: 0.7 })
  const lean = useTransform(speed, (v) => (across && !reduced ? clamp(-v / 170, -9, 9) : 0))
  const stretch = useTransform(speed, (v) => (reduced ? 1 : 1 + Math.min(Math.abs(v) / 9000, 0.12)))

  /* A locked colour stays put when the wave passes, and feels it. */
  const beat = useWave((s) => s.beat)
  const heard = useRef(beat)
  const jolt = useMotionValue(0)
  useEffect(() => {
    if (heard.current === beat) return
    heard.current = beat
    if (color.locked && !reduced) animate(jolt, 0, { type: 'spring', stiffness: 900, damping: 11, mass: 0.7, velocity: 420, delay: waveDelay(item.current, group.current, across) + 0.12 })
  }, [beat, color.locked, reduced, jolt, group, across])
  const x = useTransform([jolt, rise], ([j, r]: number[]) => (across ? `${j}px` : `calc(${-r! * 100}% + ${j}px)`))

  const grip = (e: ReactPointerEvent) => { setHeld(true); drag.start(e) }
  const act = 'grid place-items-center rounded-[3px] transition-[background-color,opacity,transform] duration-150 hover:bg-current/15 active:scale-90 focus-visible:outline-current'
  const reveal = 'opacity-0 group-hover/col:opacity-100 group-has-[:focus-visible]/col:opacity-100'
  const lock = (size: string) => (
    <button tabIndex={tab} aria-pressed={color.locked} aria-label={`${color.locked ? 'Unlock' : 'Lock'} ${name}`} title={color.locked ? 'Unlock (L)' : 'Lock (L)'} className={`${act} pointer-events-auto ${size} ${color.locked ? '' : across ? reveal : 'opacity-70'}`} onClick={(e) => { e.stopPropagation(); update(color.id, { locked: !color.locked }) }}>
      <motion.span key={String(color.locked)} initial={{ scale: 0.6, rotate: color.locked ? -18 : 18 }} animate={{ scale: 1, rotate: 0 }} transition={spring.snap}><Icon name={color.locked ? 'lock' : 'unlock'} size={18} /></motion.span>
    </button>
  )

  // Framer measures a draggable element on every render, so on a wide screen only the column under the mouse is one.
  return (
    <Reorder.Item
      ref={item} value={color} as="li" layout={wide ? 'position' : true} layoutDependency={frame} drag={wide && !hovered && !held ? false : across ? 'x' : 'y'} dragListener={false} dragControls={drag} transition={spring.glide}
      onDragEnd={() => { endGesture(); setHeld(false) }} style={{ flexGrow, [across ? 'x' : 'y']: along }}
      className="group/col relative basis-0 outline-none"
      data-col={color.id} tabIndex={tab} aria-current={selected || undefined} aria-label={`${name}, ${hex}${color.locked ? ', locked' : ''}`}
      onFocus={(e) => e.target === e.currentTarget && select(color.id)}
      onClick={() => { select(color.id); onPick?.() }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onPick?.() }}
      onPointerDown={(e) => { if (wide && full && e.pointerType === 'mouse' && e.button === 0 && !(e.target as Element).closest('button, [role=separator]')) grip(e) }}
      onPointerUp={() => setHeld(false)}
    >
      {/* Keeps the gap shut while a locked colour is jolted. */}
      {color.locked && beat > 0 && !held && <span aria-hidden className="absolute inset-0" style={{ background: color.hex }} />}
      <motion.div className="absolute inset-0" style={{ x, y: riseY, skewX: lean, scaleX: stretch }}>
        <span aria-hidden className="absolute inset-x-0 top-full -mt-px h-1/4" style={{ background: color.hex }} />
        <div className="absolute inset-0 overflow-hidden [container-type:size]">
          <Paint hex={color.hex} name={name} delay={() => waveDelay(item.current, group.current, across)}>
            {(coat, label, top) => (
              <motion.div className="absolute inset-0" style={{ color: readableOn(coat), opacity: shows }}>
                {across ? <Tall coat={coat} name={label} weight={color.weight} slim={slim} tab={tab} live={top} /> : <Band coat={coat} name={label} weight={color.weight} compact={!full} />}
              </motion.div>
            )}
          </Paint>
          <motion.div className="pointer-events-none absolute inset-0 transition-colors duration-200" style={{ color: readableOn(color.hex), opacity: shows }}>
            {slim ? (
              <span className="absolute right-1 top-1/2 -translate-y-1/2 pointer-coarse:hidden">{lock('size-9')}</span>
            ) : across ? (
              <div className="absolute inset-x-2.5 top-3 flex flex-col items-start @[168px]:flex-row">
                {lock('size-9')}
                <button tabIndex={tab} aria-label={`Copy ${hex}`} title="Copy HEX (C)" className={`${act} ${reveal} pointer-events-auto size-9`} onClick={(e) => { e.stopPropagation(); void copy(hex, hex) }}><Icon name="copy" /></button>
                <button tabIndex={tab} aria-label={`Remove ${name}`} title="Remove (Delete)" className={`${act} ${reveal} pointer-events-auto size-9`} onClick={(e) => { e.stopPropagation(); removeColour(color.id) }}><Icon name="close" /></button>
                <span aria-hidden title="Drag to reorder (Alt + arrow keys)" className={`pointer-events-auto grid size-9 cursor-grab place-items-center active:cursor-grabbing ${reveal}`}><Icon name="drag" /></span>
              </div>
            ) : (
              <div className="flex h-full items-center justify-end">
                {lock('h-full max-h-11 w-11')}
                {full && <span aria-hidden className="pointer-events-auto mr-1 grid h-11 w-11 cursor-grab touch-none place-items-center opacity-70" onPointerDown={grip} onClick={(e) => e.stopPropagation()}><Icon name="drag" /></span>}
              </div>
            )}
            {(across || mode === 'compact') && <motion.span aria-hidden initial={false} animate={across ? { scaleY: selected ? 1 : hovered ? 0.4 : 0 } : { scaleX: selected ? 1 : 0 }} transition={spring.snap} className={`absolute bg-current ${across ? 'inset-x-0 bottom-0 h-[5px] origin-bottom' : 'inset-y-0 left-0 w-[5px] origin-left'}`} />}
          </motion.div>
        </div>
      </motion.div>
      {full && here && <Seam a={color} b={next} aName={name} bName={nextName} index={index} tab={tab} wide={wide} full={count >= MAX_COLORS} group={group} setResizing={setHeld} />}
    </Reorder.Item>
  )
})

const share = (w: number) => `${Math.round(w * 100)}%`

/** Below 120px the name turns and runs up the column, so it never has to break. It stops short of the buttons at the top. */
function Tall({ coat, name, weight, slim, tab, live }: { coat: string; name: string; weight: number; slim: boolean; tab: number; live: boolean }) {
  const hex = format.hex(coat)
  const value = 'value @[150px]:text-[12px]'
  return (
    <>
      <motion.div initial={false} animate={slim ? { opacity: 0, scale: 0.45 } : { opacity: 1, scale: 1 }} transition={spring.glide} className={`absolute inset-x-4 bottom-5 flex origin-bottom-left flex-col items-start gap-2 @max-[119px]:inset-x-2 ${slim ? 'pointer-events-none' : ''}`}>
        <span className="title text-[clamp(16px,13cqw,34px)] @min-[120px]:line-clamp-3 @min-[120px]:w-full @min-[120px]:[overflow-wrap:anywhere] @max-[119px]:mb-1 @max-[119px]:max-h-[max(60px,calc(100cqh-236px))] @max-[119px]:rotate-180 @max-[119px]:truncate @max-[119px]:text-[24px] @max-[119px]:leading-[1.3] @max-[119px]:[writing-mode:vertical-rl]">{name}</span>
        <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
          {live && !slim
            ? <button tabIndex={tab} className={`${value} -mx-1 -my-1 rounded-[2px] px-1 py-1 hover:bg-current/15 focus-visible:outline-current`} title="Copy HEX" aria-label={`Copy ${hex}`} onClick={(e) => { e.stopPropagation(); void copy(hex, hex) }}>{hex}</button>
            : <span className={value}>{hex}</span>}
          <span className={value} title="Share of the palette">{share(weight)}</span>
        </span>
      </motion.div>
      <motion.div aria-hidden initial={false} animate={slim ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.7 }} transition={spring.glide} className="pointer-events-none absolute inset-x-3 bottom-2 hidden h-10 origin-bottom-left flex-col justify-center @[104px]:flex">
        <span className="truncate pr-7 font-[560] leading-tight">{name}</span><span className="value">{hex}</span>
      </motion.div>
    </>
  )
}
const Band = ({ coat, name, weight, compact }: { coat: string; name: string; weight: number; compact: boolean }) => (
  <div className={`flex h-full min-w-0 pl-4 ${compact ? 'items-center gap-3 pr-14' : 'flex-col justify-center gap-0.5 pr-28'}`}>
    <span className={`title truncate ${compact ? 'text-[15px] leading-[1.3]' : 'text-[19px] leading-[1.2]'}`}>{name}</span>
    <span className="value flex gap-3"><span>{format.hex(coat)}</span><span>{share(weight)}</span></span>
  </div>
)

/** The line between two colours: drag it to share out the space, or press the plus to mix a colour in between. */
function Seam({ a, b, aName, bName, index, tab, wide, full, group, setResizing }: { a: StudioColor; b?: StudioColor; aName: string; bName?: string; index: number; tab: number; wide: boolean; full: boolean; group: RefObject<HTMLUListElement | null>; setResizing: (v: boolean) => void }) {
  const { add } = useStudio.getState()
  const total = a.weight + (b?.weight ?? 0)
  const resize = (weight: number) => {
    if (!b) return
    const w = Math.min(total - MIN_SHARE, Math.max(MIN_SHARE, weight))
    const { update } = useStudio.getState()
    const gesture = `seam:${a.id}:${b.id}`
    update(a.id, { weight: w }, gesture)
    update(b.id, { weight: total - w }, gesture)
  }
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const box = group.current!.getBoundingClientRect()
    const size = wide ? box.width : box.height
    const start = wide ? e.clientX : e.clientY
    const from = a.weight
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    holdLive()
    setResizing(true)
    const move = (m: PointerEvent) => resize(from + ((wide ? m.clientX : m.clientY) - start) / size)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', up)
      setResizing(false)
      endGesture()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', up)
  }
  return (
    <div data-seam className={`group/seam absolute z-10 ${wide ? `inset-y-0 w-4 ${b ? '-right-2' : 'right-0'}` : `inset-x-0 h-4 ${b ? '-bottom-2' : 'bottom-0'}`}`} onClick={(e) => e.stopPropagation()}>
      {b && (
        <div
          role="separator" tabIndex={tab} aria-orientation={wide ? 'vertical' : 'horizontal'} aria-label={`Proportion of ${aName} to ${bName}`} aria-valuenow={Math.round(a.weight * 100)} aria-valuemin={3} aria-valuemax={Math.round(total * 100) - 3}
          className={`absolute inset-0 touch-none outline-none after:absolute after:bg-ink after:opacity-0 after:transition-opacity hover:after:opacity-100 focus-visible:after:opacity-100 ${wide ? 'cursor-col-resize after:inset-y-0 after:left-[7px] after:w-0.5' : 'cursor-row-resize after:inset-x-0 after:top-[7px] after:h-0.5'}`}
          onPointerDown={onPointerDown}
          onKeyDown={(e) => {
            if (e.altKey) return
            const d = { ArrowRight: 0.01, ArrowDown: 0.01, ArrowLeft: -0.01, ArrowUp: -0.01 }[e.key]
            if (!d) return
            e.preventDefault()
            resize(a.weight + d)
          }}
          onBlur={endGesture}
        />
      )}
      {!full && (
        <button
          tabIndex={tab} aria-label={b ? `Add a colour between ${aName} and ${bName}` : `Add a colour after ${aName}`} title="Add a colour"
          onPointerDown={(e) => e.stopPropagation()} onClick={() => add(index)}
          className={`absolute grid size-7 place-items-center rounded-full transition-[opacity,transform] duration-150 after:absolute after:-inset-2 focus-visible:opacity-100 active:scale-90 ${wide ? `bg-ink text-invert top-1/2 -translate-y-1/2 opacity-0 group-hover/seam:opacity-100 pointer-coarse:opacity-100 ${b ? 'left-1/2 -translate-x-1/2' : 'right-2'}` : `right-[104px] scale-[.86] ${b ? 'top-1/2 -translate-y-1/2' : 'bottom-1'}`}`}
          style={wide ? undefined : { background: a.hex, color: readableOn(a.hex) }}
        ><Icon name="plus" size={14} /></button>
      )}
    </div>
  )
}
