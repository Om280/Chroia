import { animate, AnimatePresence, motion, useDragControls, useMotionValue, useReducedMotion, type Variants } from 'framer-motion'
import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { curve, spring } from '@/lib/motion'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { Columns } from '@/studio/Columns'
import { ExportDialog } from '@/studio/ExportDialog'
import { Inspector } from '@/studio/Inspector'
import { Origin } from '@/studio/Origin'
import { Rail, RegenerateButton } from '@/studio/Rail'
import { Retry } from '@/studio/Retry'
import { SaveDialog } from '@/studio/SaveDialog'
import { useShortcuts } from '@/studio/shortcuts'
import { Toolbar, VIEWS, type View } from '@/studio/Toolbar'
import { useMedia } from '@/studio/util'

const LABS = {
  preview: lazy(() => import('@/preview').then((m) => ({ default: m.PreviewStudio }))),
  gradient: lazy(() => import('@/preview').then((m) => ({ default: m.GradientLab }))),
  vision: lazy(() => import('@/preview').then((m) => ({ default: m.VisionLab }))),
}

const ORDER = VIEWS.map((v) => v.value)
const INSPECTOR = 340
const STRIP = 56
/** Room beside the strip for its two buttons, or the height of the row below it on a phone. */
const ACTIONS = { wide: 278, narrow: 53 }

/** Height of an element, kept up to date. */
function useHeight(): [(el: HTMLElement | null) => void, number] {
  const [height, set] = useState(0)
  const watch = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    watch.current?.disconnect()
    if (!el) return
    set(el.offsetHeight)
    watch.current = new ResizeObserver(() => set(el.offsetHeight))
    watch.current.observe(el)
  }, [])
  return [ref, height]
}

export default function Studio() {
  const [params, setParams] = useSearchParams()
  const wide = useMedia('(min-width: 1024px)')
  const reduced = useReducedMotion()
  const view: View = VIEWS.find((v) => v.value === params.get('view'))?.value ?? 'compose'
  const last = useRef(view)
  const [from, setFrom] = useState<View>(view)
  if (last.current !== view) { setFrom(last.current); last.current = view }
  const [origin, setOrigin] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [side, setSide] = useState(false)
  const [dialog, setDialog] = useState<'save' | 'export' | null>(null)
  const picture = useStudio((s) => !!s.source?.thumb_url)
  useShortcuts()
  // Fetched ahead, so the first switch is not held up by the network.
  useEffect(() => { const t = setTimeout(() => void import('@/preview').catch(() => {}), 1200); return () => clearTimeout(t) }, [])

  const compose = view === 'compose'
  const showOrigin = origin && picture && compose
  const onView = (v: View) => {
    setSheet(false)
    setParams((p) => { if (v === 'compose') p.delete('view'); else p.set('view', v); return p }, { replace: true })
  }
  const Lab = view === 'compose' ? null : LABS[view]
  const rail = compose && !sheet && (wide || !showOrigin)
  const panel = wide && (compose || side)

  /* The palette is one block that the rest of the page is arranged around. It shrinks to a strip like a blind going up,
     and the workspace is already standing behind it. */
  const [stage, setStage] = useState({ W: 0, H: 0 })
  const [railRef, railH] = useHeight()
  const stageRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const read = () => setStage({ W: el.clientWidth, H: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { W, H } = stage
  const room = W - (wide ? INSPECTOR : 0)
  const picW = Math.round(room * (W < 1280 ? 0.38 : 0.46))
  const picH = Math.round(H * 0.44)
  const x = wide && showOrigin ? picW : 0
  const y = !wide && showOrigin && !sheet ? picH : 0
  const w = !wide ? W : compose ? room - x : W - ACTIONS.wide
  const h = !compose ? STRIP : Math.max(160, (sheet ? Math.round(H * 0.42) : rail ? H - railH : H) - y)
  const box = { left: useMotionValue(0), top: useMotionValue(0), width: useMotionValue(0), height: useMotionValue(0) }
  const was = useRef({ W: 0, H: 0, railH: 0 })
  useLayoutEffect(() => {
    // Follow the window exactly; only moves between arrangements have weight.
    const resized = was.current.W !== W || was.current.H !== H
    // The rail's first measure belongs to whatever is already going on: the first paint, or a move that has just begun.
    const found = !was.current.railH && railH > 0
    was.current = { W, H, railH }
    for (const [k, to] of [['left', x], ['top', y], ['width', w], ['height', h]] as const) {
      if (resized || reduced || (found && !box[k].isAnimating())) box[k].jump(to)
      else if (box[k].get() !== to) animate(box[k], to, compose ? spring.heavy : spring.glide) // a strip this thin has no room to overshoot
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y, w, h, W, H, railH, reduced, compose])

  const forward = ORDER.indexOf(view) > ORDER.indexOf(from) ? 1 : -1
  const below = STRIP + (wide ? 0 : ACTIONS.narrow)

  return (
    <div className="fixed inset-x-0 bottom-0 top-[var(--nav-h)] flex flex-col bg-bg">
      <h1 className="sr-only">Studio</h1>
      <Toolbar view={view} onView={onView} origin={showOrigin} onOrigin={() => { setOrigin(!showOrigin); if (!compose) onView('compose') }} onSave={() => setDialog('save')} onExport={() => setDialog('export')} />
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false} custom={{ forward, curtain: compose }}>
          {Lab && (
            <motion.div
              key={view} custom={{ forward, curtain: from === 'compose' }} variants={LAB} initial="enter" animate="stay" exit="leave"
              className="scroll-thin absolute inset-x-0 bottom-0 overflow-y-auto bg-bg" style={{ top: below, right: panel ? INSPECTOR : 0 }}
            >
              <LabBoundary><Suspense fallback={<div className="m-4 h-[calc(100%-32px)] animate-pulse bg-sunken" />}><Lab /></Suspense></LabBoundary>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {!compose && (
            <motion.div key="actions" initial={{ y: -STRIP * 2 }} animate={{ y: 0 }} exit={{ y: -STRIP * 2, transition: { duration: 0.18, ease: curve.launch } }} transition={spring.glide}
              className="absolute right-0 z-[2] flex items-center justify-between gap-2 border-b border-line bg-bg px-3" style={wide ? { top: 0, height: STRIP, width: ACTIONS.wide } : { top: STRIP, height: ACTIONS.narrow, left: 0 }}>
              <RegenerateButton />
              <button className={`btn ${(wide ? side : sheet) ? 'btn-solid' : ''}`} aria-pressed={wide ? side : sheet} onClick={() => (wide ? setSide(!side) : setSheet(!sheet))}>Edit colour</button>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {showOrigin && !(sheet && !wide) && (
            <motion.div key="origin" initial={wide ? { x: '-100%' } : { y: '-100%' }} animate={{ x: 0, y: 0 }} exit={wide ? { x: '-100%' } : { y: '-100%' }} transition={spring.heavy}
              className="absolute left-0 top-0 z-[2] overflow-hidden" style={wide ? { width: picW, height: H - railH } : { width: W, height: picH }}>
              <Origin onClose={() => setOrigin(false)} />
            </motion.div>
          )}
        </AnimatePresence>

        {W > 0 && (
          <motion.div className={`absolute z-[2] overflow-hidden ${compose ? '' : 'border-b border-line'}`} style={box}>
            <Columns key={wide ? 'wide' : 'narrow'} wide={wide} mode={!compose ? 'slim' : !wide && (sheet || showOrigin) ? 'compact' : 'full'} onPick={wide || !compose ? undefined : () => setSheet(true)} />
          </motion.div>
        )}

        <AnimatePresence initial={false}>
          {rail && (
            <motion.div key="rail" ref={railRef} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', transition: { duration: 0.22, ease: curve.launch } }} transition={spring.glide}
              className="absolute bottom-0 left-0 z-[3] border-t border-line bg-bg after:absolute after:inset-x-0 after:top-full after:h-10 after:bg-bg" style={{ right: wide ? INSPECTOR : 0 }}>
              <Rail />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {panel && (
            <motion.aside key="inspector" aria-label="Inspector" initial={{ x: '104%' }} animate={{ x: 0 }} exit={{ x: '104%', transition: { duration: 0.22, ease: curve.launch } }} transition={spring.glide}
              className="absolute bottom-0 right-0 z-[3] border-l border-line bg-bg after:absolute after:inset-y-0 after:left-full after:w-10 after:bg-bg" style={{ width: INSPECTOR, top: compose ? 0 : STRIP }}>
              <Inspector />
            </motion.aside>
          )}
          {!wide && sheet && <Sheet key="sheet" onClose={() => setSheet(false)} />}
        </AnimatePresence>
      </div>
      <SaveDialog open={dialog === 'save'} onClose={() => setDialog(null)} />
      <ExportDialog open={dialog === 'export'} onClose={() => setDialog(null)} />
    </div>
  )
}

/** From the palette, the blind reveals the workspace, so it stands still. Between workspaces one pushes the other along. */
interface Move { forward: number; curtain: boolean }
const LAB: Variants = {
  enter: ({ forward, curtain }: Move) => (curtain ? { x: 0 } : { x: `${forward * 100}%` }),
  stay: { x: 0, zIndex: 1, transition: { duration: 0.55, ease: curve.surge } },
  leave: ({ forward, curtain }: Move) => (curtain ? { x: 0, opacity: 0.99, transition: { duration: 0.8 } } : { x: `${forward * -40}%`, zIndex: 0, transition: { duration: 0.55, ease: curve.surge } }),
}

/** Takes the lower part of the stage and the palette moves up to make room, so the colours being edited stay in view above. */
function Sheet({ onClose }: { onClose: () => void }) {
  const drag = useDragControls()
  return (
    <motion.section
      aria-label="Inspector" className="absolute inset-x-0 bottom-0 z-20 flex h-[58%] flex-col border-t border-line bg-bg after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-bg"
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', transition: { duration: 0.2, ease: curve.launch } }} transition={spring.glide}
      drag="y" dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }} onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 500) onClose() }}
    >
      <div className="relative flex h-11 shrink-0 touch-none items-center justify-end px-2" onPointerDown={(e) => { if (!(e.target as Element).closest('button')) drag.start(e) }}>
        <span aria-hidden className="absolute left-1/2 top-2.5 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong" />
        <button className="btn btn-quiet btn-icon" aria-label="Close the inspector" onClick={onClose}><Icon name="down" /></button>
      </div>
      <div className="min-h-0 flex-1"><Inspector /></div>
    </motion.section>
  )
}

/** A workspace that fails to load or draw must not take the editor with it. */
class LabBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() {
    return this.state.failed ? <div className="p-6"><Retry message="This workspace didn’t load. Reload the page to try it again. Your palette is kept." onRetry={() => window.location.reload()} /></div> : this.props.children
  }
}
