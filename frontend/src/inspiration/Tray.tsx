import { motion, useReducedMotion } from 'framer-motion'
import { useLayoutEffect, useRef, useState } from 'react'
import { spring } from '@/lib/motion'
import type { Board, Pin } from '@/lib/types'
import { Slider } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { pinCount } from './Boards'
import { fly, FLIGHT } from './fly'
import { pinName } from './PinGrid'
import { MAX_PINS, remove, type Selection } from './selection'

export interface Settings { count: number; fidelity: number }

const faith = (v: number) => (v > 0.85 ? 'Faithful' : v > 0.5 ? 'Mostly faithful' : v > 0.15 ? 'Loose' : 'Very loose')

const onScreen = (r: DOMRect) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight
function Thumb({ pin, onRemove }: { pin: Pin; onRemove: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const flown = useRef(false)
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    if (flown.current || reduced || !pin.image_url) return
    flown.current = true
    const tile = document.querySelector(`[data-pin="${CSS.escape(pin.id)}"]`)?.getBoundingClientRect()
    const here = ref.current!.getBoundingClientRect()
    // The tray may still be on its way up: aim at where it will rest.
    const rise = ref.current!.closest('section')!.getBoundingClientRect().bottom - window.innerHeight
    if (tile && onScreen(tile) && here.width && here.left < window.innerWidth) fly(pin.image_url, tile, new DOMRect(here.left, here.top - rise, here.width, here.height))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <motion.button ref={ref} className="group relative block size-14" aria-label={`Remove ${pinName(pin)}`} title="Remove" onClick={onRemove} whileTap={{ scale: 0.9 }}>
      <motion.span className="block size-full" initial={reduced ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring.snap, damping: 20, delay: FLIGHT * 0.86 }}>
        <img src={pin.image_url ?? ''} alt="" loading="lazy" className="size-full bg-sunken object-cover" />
        <span className="absolute right-0 top-0 flex size-5 items-center justify-center bg-ink text-invert"><Icon name="close" size={11} /></span>
      </motion.span>
    </motion.button>
  )
}

/** What will be composed, and how. With nothing selected it offers the board that is open. */
export function Tray({ selection, setSelection, board, settings, setSettings, onCompose }: { selection: Selection; setSelection: (s: Selection) => void; board: Pick<Board, 'id' | 'name' | 'pin_count'> | null; settings: Settings; setSettings: (s: Settings) => void; onCompose: () => void }) {
  const [tuning, setTuning] = useState(false)
  const n = selection.pins.length
  return (
    <motion.section initial={{ y: '110%' }} animate={{ y: 0 }} transition={spring.glide} aria-label="Selection" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg px-[var(--gutter)] pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 lg:flex-nowrap">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-4 lg:basis-auto">
          <p className="shrink-0 font-[550]" aria-live="polite">{n ? `${n} ${n === 1 ? 'Pin' : 'Pins'}` : pinCount(board?.pin_count ?? null)}</p>
          {n ? (
            <ul className="scroll-thin flex min-w-0 gap-1 overflow-x-auto">
              {selection.pins.map((p) => (
                <li key={p.id} className="shrink-0">
                  <Thumb pin={p} onRemove={() => setSelection(remove(selection, p.id))} />
                </li>
              ))}
            </ul>
          ) : <p className="truncate text-ink-2">{(board?.pin_count ?? 0) > MAX_PINS ? `The first ${MAX_PINS} are read. ` : ''}Select Pins to use only those.</p>}
        </div>
        <div className={`w-full grid-cols-2 gap-6 lg:grid lg:w-[380px] lg:shrink-0 ${tuning ? 'grid' : 'hidden'}`}>
          <Slider label="Fidelity" value={settings.fidelity} min={0} max={1} step={0.05} format={faith} onChange={(fidelity) => setSettings({ ...settings, fidelity })} />
          <Slider label="Colours" value={settings.count} min={2} max={12} onChange={(count) => setSettings({ ...settings, count })} />
        </div>
        <div className="flex w-full gap-2 lg:w-auto">
          <button className="btn btn-lg !px-4 lg:hidden" aria-expanded={tuning} onClick={() => setTuning(!tuning)}>Adjust</button>
          <button className="btn btn-solid btn-lg min-w-0 flex-1" onClick={onCompose}><span className="truncate">{n ? `Compose from ${n} ${n === 1 ? 'Pin' : 'Pins'}` : 'Compose from the whole board'}</span></button>
        </div>
      </div>
    </motion.section>
  )
}
