import { motion } from 'framer-motion'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { spring } from '@/lib/motion'
import { ACCEPT, ingestImage } from '@/state/ingest'
import { endGesture, useStudio } from '@/state/studio'
import { Segmented } from '@/ui/controls'
import { Icon } from '@/ui/Icon'

export const VIEWS = [{ value: 'compose', label: 'Compose' }, { value: 'preview', label: 'Preview' }, { value: 'gradient', label: 'Gradient' }, { value: 'vision', label: 'Vision' }] as const
export type View = (typeof VIEWS)[number]['value']

interface Props { view: View; onView: (v: View) => void; origin: boolean; onOrigin: () => void; onSave: () => void; onExport: () => void }
export function Toolbar({ view, onView, origin, onOrigin, onSave, onExport }: Props) {
  const { title, rename, undo, redo, past, future, savedId } = useStudio()
  return (
    <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-line px-4 py-1.5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center gap-2">
        <div className="relative min-w-0 max-w-full rounded-[3px] focus-within:bg-sunken hover:bg-sunken -ml-2">
          {/* The hidden copy of the text gives the field its width. */}
          <span aria-hidden className="title invisible block h-9 min-w-24 overflow-hidden whitespace-pre px-2 text-[18px]">{title || 'Untitled palette'}</span>
          <input aria-label="Palette name" className="title absolute inset-0 w-full truncate bg-transparent px-2 text-[18px] outline-none placeholder:text-ink-3" value={title} maxLength={120} placeholder="Untitled palette" onChange={(e) => rename(e.target.value)} onBlur={() => { endGesture(); if (!title.trim()) rename('Untitled palette') }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </div>
        <SourceLink origin={origin} onOrigin={onOrigin} />
        <StartFrom />
      </div>
      <Segmented label="Workspace" value={view} options={VIEWS} onChange={onView} className="max-lg:order-last max-lg:col-span-2 max-lg:my-1" />
      <div className="flex items-center justify-end gap-1">
        <button className="btn btn-quiet btn-icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}><Icon name="undo" /></button>
        <button className="btn btn-quiet btn-icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><Icon name="redo" /></button>
        <button className="btn max-sm:w-9 max-sm:!px-0 max-sm:pointer-coarse:w-11 sm:ml-2" onClick={onSave} aria-label={savedId ? 'Save changes' : 'Save palette'}><Icon name="save" /><span className="max-sm:hidden">Save</span></button>
        <button className="btn max-sm:w-9 max-sm:!px-0 max-sm:pointer-coarse:w-11 sm:ml-1" onClick={onExport} aria-label="Export palette"><Icon name="export" /><span className="max-sm:hidden">Export</span></button>
      </div>
    </div>
  )
}

/** Every way to begin again, always in reach. */
function StartFrom() {
  const [open, setOpen] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const item = 'flex h-9 w-full items-center gap-2.5 rounded-[3px] px-2.5 text-left font-[540] hover:bg-sunken pointer-coarse:h-11'
  return (
    <div className="relative shrink-0" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }} onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); e.currentTarget.querySelector('button')?.focus() } }}>
      <button className="btn btn-quiet !px-2" aria-expanded={open} aria-label="Start from something new" title="Start from a picture, a mood or Pinterest" onClick={() => setOpen(!open)}><Icon name="plus" /><span className="max-xl:hidden">Start from</span></button>
      <input ref={file} type="file" accept={ACCEPT} hidden data-testid="picture" onChange={(e) => { void ingestImage(e.target.files?.[0], navigate); e.target.value = '' }} />
      {open && (
        <motion.div initial={{ opacity: 0, scale: 0.9, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={spring.snap} className="absolute left-0 top-full z-50 mt-1 w-44 origin-top-left rounded-[5px] bg-surface p-1 shadow-[0_0_0_1px_var(--line),0_14px_40px_rgb(0_0_0/.22)] max-sm:-left-16">
          <button className={item} onClick={() => { setOpen(false); file.current!.click() }}><Icon name="image" />A picture</button>
          <Link className={item} to="/mood"><Icon name="search" />A mood</Link>
          <Link className={item} to="/inspiration"><Icon name="dots" />Pinterest</Link>
          <Link className={item} to="/library"><Icon name="save" />Your library</Link>
        </motion.div>
      )}
    </div>
  )
}

function SourceLink({ origin, onOrigin }: { origin: boolean; onOrigin: () => void }) {
  const source = useStudio((s) => s.source)
  if (!source) return null
  if (source.kind === 'image' && source.thumb_url) {
    return (
      <button className={`btn btn-quiet shrink-0 !gap-2 !px-1.5 ${origin ? '!bg-sunken !text-ink' : ''}`} aria-pressed={origin} onClick={onOrigin} title="See where each colour lives in the picture">
        <img src={source.thumb_url} alt="" className="h-6 w-8 object-cover" /><span className="max-xl:sr-only">{origin ? 'Hide picture' : 'View picture'}</span>
      </button>
    )
  }
  if (source.kind === 'pinterest') {
    const pin = source.pinterest?.pin_ids.length === 1 && !source.pinterest.sample ? source.pinterest.pin_ids[0] : null
    return pin
      ? <a className="btn btn-quiet shrink-0 max-sm:!hidden" href={`https://www.pinterest.com/pin/${encodeURIComponent(pin)}/`} target="_blank" rel="noreferrer">View Pin<Icon name="external" size={14} /></a>
      : <Link className="btn btn-quiet shrink-0 max-sm:!hidden" to="/inspiration">From Pinterest</Link>
  }
  return source.kind === 'vibe' ? <Link className="btn btn-quiet shrink-0 max-sm:!hidden" to="/mood">From a mood</Link> : null
}
