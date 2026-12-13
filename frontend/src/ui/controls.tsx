import { motion } from 'framer-motion'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { endGesture, endGestureOnBlur } from '@/state/studio'

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  /** CSS background for the track, e.g. a gradient of what each position would give. */
  track?: string
  format?: (v: number) => string
  thumb?: string
}
/** Native range underneath, so keyboard, touch and screen readers work. */
export function Slider({ label, value, min, max, step = 1, onChange, track, format = String, thumb }: SliderProps) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="group/slider">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-ink-2">{label}</label>
        <output htmlFor={id} className="value">{format(value)}</output>
      </div>
      <div className="relative flex h-7 items-center">
        <div className="pointer-events-none absolute inset-x-0 h-2.5 rounded-[2px]" style={{ background: track ?? `linear-gradient(to right, var(--ink) ${pct}%, var(--line) ${pct}%)` }} />
        <div className="pointer-events-none absolute h-5 w-3 -translate-x-1/2 rounded-[2px] border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/.45),0_1px_4px_rgb(0_0_0/.3)] group-has-[:focus-visible]/slider:outline-2 group-has-[:focus-visible]/slider:outline-offset-2 group-has-[:focus-visible]/slider:outline-ink" style={{ left: `calc(6px + (100% - 12px) * ${pct / 100})`, background: thumb ?? 'var(--ink)' }} />
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} onPointerUp={endGesture} onBlur={endGestureOnBlur} className="absolute inset-0 w-full cursor-ew-resize touch-pan-y opacity-0" />
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: readonly { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-[4px] bg-sunken p-[3px] ${className}`}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value} role="radio" aria-checked={on} aria-label={o.title} title={o.title} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
              if (!d) return
              e.preventDefault()
              const to = (i + d + options.length) % options.length
              onChange(options[to]!.value)
              ;(e.currentTarget.parentElement!.children[to] as HTMLElement).focus()
            }}
            className={`relative flex h-[30px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[2px] px-3 font-[540] transition-colors duration-150 ${on ? 'text-ink' : 'text-ink-2 hover:text-ink'}`}
          >
            {on && <motion.span layoutId={id} layoutDependency={value} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-0 rounded-[2px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/.12)]" />}
            <span className="relative flex items-center gap-1.5">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Modal built on <dialog>: focus trap, Escape and inertness come from the platform. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[86dvh] w-[calc(100vw-32px)] overflow-hidden rounded-[6px] bg-surface text-ink opacity-0 shadow-[0_30px_80px_rgb(0_0_0/.35)] transition-[opacity,transform,display] duration-200 ease-out [transition-behavior:allow-discrete] backdrop:bg-black/50 open:opacity-100 starting:open:translate-y-3 starting:open:opacity-0 ${wide ? 'max-w-[960px]' : 'max-w-[480px]'}`}>
      {open && (
        <div className="scroll-thin max-h-[86dvh] overflow-y-auto p-6">
          <h2 id={id} className="title mb-5 text-[24px]">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  )
}

/** Button that asks once more in place before doing something that can't be undone. */
export function ConfirmButton({ children, confirm, onConfirm, className = 'btn btn-quiet' }: { children: ReactNode; confirm: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return <button className={className} onBlur={() => setArmed(false)} onClick={() => { if (armed) { setArmed(false); onConfirm() } else setArmed(true) }}>{armed ? confirm : children}</button>
}

/** Proportional strip of a palette, used wherever a palette is shown small. */
export function Strip({ colors, className = 'h-10', equal }: { colors: { hex: string; weight?: number }[]; className?: string; equal?: boolean }) {
  return (
    <span className={`flex w-full overflow-hidden ${className}`} aria-hidden>
      {colors.map((c, i) => <span key={i} className="tint h-full" style={{ background: c.hex, flex: `${equal ? 1 : Math.max(c.weight ?? 1, 0.06)} 0 0` }} />)}
    </span>
  )
}
