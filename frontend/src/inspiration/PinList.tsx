import { useEffect, useState, type ReactNode } from 'react'
import type { Page, Pin } from '@/lib/types'
import { useSentinel } from '@/library/useSentinel'
import { Dialog } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { toast } from '@/ui/toast'
import { problemOf } from './errors'
import { Notice } from './Notice'
import { PinGrid, pinName, type Arrival } from './PinGrid'
import { add, EMPTY, extend, MAX_PINS, toggle, type Selection } from './selection'
import { usePages } from './usePages'

interface Props {
  listKey: string
  load: (bookmark: string | null) => Promise<Page<Pin>>
  selection: Selection
  setSelection: (s: Selection) => void
  onOne: (p: Pin) => void
  onShown?: (pins: Pin[]) => void
  heading: ReactNode
  arrival?: Arrival | null
  empty: string
}
/** Pins from a board or from a search: select, look closer, keep loading. */
export function PinList({ listKey, load, selection, setSelection, onOne, onShown, heading, arrival, empty }: Props) {
  const list = usePages(listKey, load)
  const [look, setLook] = useState<Pin | null>(null)
  const end = useSentinel<HTMLDivElement>(!!list.bookmark && !list.busy && !list.error, list.more)
  useEffect(() => onShown?.(list.items), [list.items]) // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = new Set(selection.pins.map((p) => p.id))
  const usable = list.items.filter((p) => p.analysable)
  const put = (next: Selection) => {
    if (next.pins.length === MAX_PINS && selection.pins.length === MAX_PINS && next.pins.every((p) => chosen.has(p.id))) toast(`CHROIA reads at most ${MAX_PINS} Pins at once. Remove some to add others.`)
    setSelection(next)
  }
  const all = () => {
    const next = add(selection, list.items)
    if (usable.some((p) => !next.pins.some((x) => x.id === p.id))) toast(`CHROIA reads at most ${MAX_PINS} Pins at once, so only the first ${MAX_PINS} are selected.`)
    setSelection(next)
  }
  const everything = usable.length > 0 && usable.every((p) => chosen.has(p.id))

  return (
    <div className="px-[var(--gutter)]">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-6">
        <div className="min-w-0">{heading}</div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="hidden pr-2 text-ink-2 lg:block">Click to select, Shift and click for a range</p>
          <button className="btn" disabled={!usable.length || everything} onClick={all}>Select all {usable.length || ''} loaded</button>
          <button className="btn btn-quiet" disabled={!selection.pins.length} onClick={() => setSelection(EMPTY)}>Clear selection</button>
          <button className="btn btn-quiet btn-icon" aria-label="Refresh the Pins" title="Refresh" disabled={list.busy} onClick={() => void list.reload()}><Icon name="refresh" /></button>
        </div>
      </div>

      <div className={`transition-opacity duration-200 ${list.busy && !list.bookmark && list.items.length ? 'opacity-50' : ''}`}>
        {list.items.length > 0 && <PinGrid arrival={arrival} pins={list.items} chosen={chosen} onToggle={(p, range) => put(range ? extend(selection, list.items, p) : toggle(selection, p))} onAll={all} onLook={setLook} />}
      </div>
      {list.busy && !list.items.length && <div role="status" aria-label="Loading Pins" className="columns-2 gap-3 md:columns-3 lg:columns-4 xl:columns-5">{[260, 340, 220, 380, 300, 240, 360, 280, 320, 250].map((h, i) => <div key={i} className="mb-11 animate-pulse break-inside-avoid bg-sunken" style={{ height: h }} />)}</div>}
      {!list.busy && !list.error && !list.items.length && <p className="border-t border-line py-14 text-[16px] text-ink-2">{empty}</p>}
      {!!list.error && <div className="-mx-[var(--gutter)] mt-4"><Notice problem={problemOf(list.error)} onRetry={() => void (list.items.length && list.bookmark ? list.more() : list.reload())} /></div>}
      <div ref={end} className="flex min-h-14 items-center justify-center pt-4">{list.bookmark && !list.error && <button className="btn" disabled={list.busy} onClick={list.more}>{list.busy ? 'Loading more Pins' : 'Load more Pins'}</button>}</div>

      <Dialog open={!!look} onClose={() => setLook(null)} title={look ? pinName(look) : ''} wide>
        {look && (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <img src={look.image_url ?? ''} alt={look.alt_text || pinName(look)} className="max-h-[66dvh] w-full bg-sunken object-contain" />
            <div className="flex flex-col items-start gap-4">
              {look.description && <p className="max-w-[60ch] text-[15px] text-ink-2 [overflow-wrap:anywhere]">{look.description}</p>}
              {look.image_width && look.image_height && <p className="value text-ink-2">{look.image_width} × {look.image_height}</p>}
              {look.url && <a className="flex items-center gap-1.5 underline underline-offset-2" href={look.url} target="_blank" rel="noreferrer">{look.url.includes('pinterest.') ? 'See it on Pinterest' : 'See it at its source'} <Icon name="external" size={13} /></a>}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                {look.analysable && <button className="btn btn-solid" onClick={() => { setLook(null); onOne(look) }}>Palette from this Pin</button>}
                {look.analysable && <button className="btn" onClick={() => put(toggle(selection, look))}>{chosen.has(look.id) ? 'Remove from selection' : 'Add to selection'}</button>}
                <button className="btn btn-quiet" onClick={() => setLook(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
