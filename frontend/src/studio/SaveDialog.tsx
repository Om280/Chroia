import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, ApiError } from '@/lib/api'
import type { Collection } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { Dialog, Strip } from '@/ui/controls'
import { toast } from '@/ui/toast'
import { plain } from './util'

export const SaveDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => <Dialog open={open} onClose={onClose} title="Save palette"><Body onClose={onClose} /></Dialog>

const NEW = '+new'
function Body({ onClose }: { onClose: () => void }) {
  const { colors, title, source, savedId } = useStudio()
  const [name, setName] = useState(title)
  const [note, setNote] = useState<string | null>(null)
  const [collection, setCollection] = useState<string | null>(null)
  const [fresh, setFresh] = useState('')
  const [collections, setCollections] = useState<Collection[]>([])
  const [saved, setSaved] = useState<{ note: string; collection_id: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.collections().then((c) => live && setCollections(c), (e: Error) => live && setError(e.message))
    if (savedId) api.palettes().then((all) => live && setSaved(all.find((p) => p.id === savedId) ?? null), () => {})
    return () => { live = false }
  }, [savedId])

  const save = async (asNew: boolean) => {
    const clean = name.trim()
    if (!clean) return setError('Give the palette a name.')
    if (collection === NEW && !fresh.trim()) return setError('Give the new collection a name.')
    setBusy(true)
    setError(null)
    try {
      let collection_id = collection
      if (collection === NEW) {
        const made = await api.createCollection(fresh.trim())
        // Keep it selected, so a failed save doesn't create the collection twice.
        setCollections((c) => [...c, made])
        setCollection(made.id)
        collection_id = made.id
      }
      const body = { name: clean, colors: plain(colors) }
      const done = savedId && !asNew
        // Only what was touched is sent, so an unseen note or collection is never wiped.
        ? await api.updatePalette(savedId, { ...body, ...(collection !== null && { collection_id: collection_id || null }), ...(note !== null && { note }) })
        : await api.savePalette({ ...body, source_id: source?.id ?? null, collection_id: (collection_id ?? saved?.collection_id) || null, note: note ?? saved?.note ?? '' })
      const s = useStudio.getState()
      if (clean !== s.title) s.rename(clean)
      s.markSaved(done.id)
      toast(savedId && !asNew ? 'Palette updated' : 'Palette saved')
      onClose()
    } catch (e) {
      if (savedId && !asNew && e instanceof ApiError && e.status === 404) {
        useStudio.getState().markSaved(null)
        setError('That saved palette was deleted. Save this one as a new palette.')
      } else setError(e instanceof Error ? e.message : 'The palette could not be saved. Try again.')
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void save(false) }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Strip colors={colors} className="h-16" />
      <label className="block"><span className="mb-1.5 block font-[540]">Name</span><input autoFocus className="field" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} /></label>
      <label className="block"><span className="mb-1.5 block font-[540]">Collection</span>
        <select className="field" value={collection ?? saved?.collection_id ?? ''} onChange={(e) => setCollection(e.target.value)}>
          <option value="">None</option>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value={NEW}>New collection</option>
        </select>
      </label>
      {collection === NEW && <label className="block"><span className="mb-1.5 block font-[540]">Collection name</span><input autoFocus className="field" value={fresh} maxLength={80} onChange={(e) => setFresh(e.target.value)} /></label>}
      <label className="block"><span className="mb-1.5 block font-[540]">Note <span className="font-normal text-ink-2">(optional)</span></span><textarea className="field !h-20 resize-none py-2" value={note ?? saved?.note ?? ''} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label>
      {error && <p role="alert" className="border-l-2 border-ink pl-3">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Link to="/library" className="mr-auto text-ink-2 underline underline-offset-4 hover:text-ink">Open library</Link>
        {savedId && <button type="button" className="btn" disabled={busy} onClick={() => save(true)}>Save as new</button>}
        <button className="btn btn-solid" disabled={busy}>{busy ? 'Saving' : savedId ? 'Update palette' : 'Save palette'}</button>
      </div>
    </form>
  )
}
