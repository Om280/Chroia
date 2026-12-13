import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { Color, SavedPalette, Source } from '@/lib/types'
import { ACCEPT } from '@/state/ingest'
import { useStudio } from '@/state/studio'
import { Dialog, Strip } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { toastError } from '@/ui/toast'

const Row = ({ title, colors, onClick }: { title: string; colors: Color[]; onClick: () => void }) => (
  <button className="group w-full text-left" onClick={onClick}>
    <Strip colors={colors} className="h-14" />
    <span className="block truncate pb-3 pt-1.5 font-[540] underline-offset-2 group-hover:underline">{title}</span>
  </button>
)

/** Everything a side can be: the palette in hand, something saved, something from history, or a new picture. */
export function Picker({ open, side, onClose, onPick }: { open: boolean; side: 'A' | 'B'; onClose: () => void; onPick: (value: string) => void }) {
  return <Dialog open={open} onClose={onClose} title={`Choose palette ${side}`} wide><Choices onPick={onPick} /></Dialog>
}

function Choices({ onPick }: { onPick: (value: string) => void }) {
  const { colors, title } = useStudio()
  const [saved, setSaved] = useState<SavedPalette[] | null>(null)
  const [history, setHistory] = useState<{ items: Source[]; next: string | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [reading, setReading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const live = useRef(true)

  const load = () => {
    setFailed(false)
    Promise.all([api.palettes(), api.history()]).then(([p, h]) => { setSaved(p); setHistory(h) }, () => setFailed(true))
  }
  useEffect(() => {
    live.current = true
    load()
    return () => { live.current = false }
  }, [])

  const upload = async (f: File | undefined) => {
    if (!f) return
    setReading(true)
    try {
      const s = await api.image(f)
      if (live.current) onPick(`source:${s.id}`)
    } catch (e) {
      toastError(e)
      setReading(false)
    }
  }
  const older = () => api.history(history!.next).then((h) => setHistory((p) => ({ items: [...p!.items, ...h.items], next: h.next })), toastError)

  return (
    <div className="grid gap-8">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Row title={`Current palette: ${title}`} colors={colors} onClick={() => onPick('current')} />
        <div>
          <input ref={file} type="file" accept={ACCEPT} hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
          <button className="btn !h-14 w-full" disabled={reading} onClick={() => file.current!.click()}><Icon name="image" /> {reading ? 'Reading the picture' : 'Upload an image'}</button>
        </div>
      </div>
      {failed && <p role="alert" className="flex items-center gap-4">Saved palettes and history didn’t load. <button className="btn" onClick={load}>Try again</button></p>}
      {!failed && !saved && <div className="h-40 animate-pulse bg-sunken" role="status" aria-label="Loading palettes" />}
      {saved && saved.length > 0 && (
        <section>
          <h3 className="mb-3 font-[550]">Saved</h3>
          <div className="grid gap-x-4 sm:grid-cols-2 md:grid-cols-3">{saved.map((p) => <Row key={p.id} title={p.name} colors={p.colors} onClick={() => onPick(`palette:${p.id}`)} />)}</div>
        </section>
      )}
      {history && history.items.length > 0 && (
        <section>
          <h3 className="mb-3 font-[550]">History</h3>
          <div className="grid gap-x-4 sm:grid-cols-2 md:grid-cols-3">{history.items.map((s) => <Row key={s.id} title={s.title} colors={s.takes[0]?.colors ?? []} onClick={() => onPick(`source:${s.id}`)} />)}</div>
          {history.next && <button className="btn mt-2" onClick={() => void older()}>Show older palettes</button>}
        </section>
      )}
      {saved?.length === 0 && history?.items.length === 0 && <p className="text-ink-2">Nothing saved or composed yet. Upload an image to compare it with your current palette.</p>}
    </div>
  )
}
