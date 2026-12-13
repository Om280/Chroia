import { motion, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { format } from '@/lib/color'
import { spring } from '@/lib/motion'
import type { Collection, SavedPalette } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { ConfirmButton } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { copy, toast, toastError } from '@/ui/toast'
import { Empty } from './Empty'
import { Hanging } from './Hanging'
import { deleteLater, isLeaving, visible } from './logic'

const KIND = { image: 'Image', vibe: 'Mood', pinterest: 'Pinterest' }
// The undo toast outlives this page, so the copy on screen may not be the one that deleted.
const RESTORED = 'chroia:restored'

export function Saved({ chosen, onPick }: { chosen: string[]; onPick: (ref: string) => void }) {
  const go = useNavigate()
  const reduced = useReducedMotion()
  const sway = useSpring(useTransform(useVelocity(useScroll().scrollY), [-3000, 3000], reduced ? [0, 0] : [-5, 5]), { stiffness: 58, damping: 5.2, mass: 1.1 })
  const [palettes, setPalettes] = useState<SavedPalette[] | null>(null)
  const [collections, setCollections] = useState<Collection[]>([])
  const [failed, setFailed] = useState(false)
  const [shelf, setShelf] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)

  const load = () => {
    setFailed(false)
    Promise.all([api.palettes(), api.collections()]).then(([p, c]) => {
      setPalettes(p.filter((x) => !isLeaving(x.id)))
      setCollections(c)
    }, () => setFailed(true))
  }
  useEffect(() => {
    load()
    addEventListener(RESTORED, load)
    return () => removeEventListener(RESTORED, load)
  }, [])

  const patch = (id: string, change: Partial<SavedPalette>) => setPalettes((list) => list && list.map((p) => (p.id === id ? { ...p, ...change } : p)))
  const save = async (p: SavedPalette, change: { name?: string; collection_id?: string | null }) => {
    patch(p.id, change)
    try { await api.updatePalette(p.id, change) } catch (e) {
      patch(p.id, { name: p.name, collection_id: p.collection_id })
      toastError(e)
    }
  }
  const open = async (p: SavedPalette) => {
    const source = p.source_id ? await api.source(p.source_id).catch(() => null) : null
    useStudio.getState().load(p.colors, { title: p.name, savedId: p.id, source, takeId: null })
    void go('/studio')
  }
  const openOriginal = async (p: SavedPalette) => {
    try {
      useStudio.getState().openSource(await api.source(p.source_id!))
      void go('/studio')
    } catch (e) { toastError(e) }
  }
  const duplicate = async (p: SavedPalette) => {
    try {
      const made = await api.savePalette({ name: `${p.name.slice(0, 114)} copy`, colors: p.colors, source_id: p.source_id, collection_id: p.collection_id, note: p.note })
      setPalettes((list) => list && [made, ...list])
      toast(`Duplicated ${p.name}`)
    } catch (e) { toastError(e) }
  }
  const remove = (p: SavedPalette) => {
    const index = palettes!.findIndex((x) => x.id === p.id)
    const back = () => setPalettes((list) => list && !list.some((x) => x.id === p.id) ? [...list.slice(0, index), p, ...list.slice(index)] : list)
    setPalettes((list) => list && list.filter((x) => x.id !== p.id))
    if (chosen.includes(`palette:${p.id}`)) onPick(`palette:${p.id}`)
    const undo = deleteLater(p.id, () => api.deletePalette(p.id), (e) => { back(); toastError(e) })
    toast(`Deleted ${p.name}`, { action: { label: 'Undo', run: () => { undo(); back(); dispatchEvent(new Event(RESTORED)) } } })
  }
  const nameShelf = async (name: string) => {
    const mode = naming
    setNaming(null)
    if (!name.trim()) return
    try {
      if (mode === 'new') {
        const c = await api.createCollection(name.trim())
        setCollections((l) => [...l, c])
        setShelf(c.id)
      } else {
        const c = await api.renameCollection(shelf!, name.trim())
        setCollections((l) => l.map((x) => (x.id === c.id ? c : x)))
      }
    } catch (e) { toastError(e) }
  }
  const dropShelf = async () => {
    try {
      await api.deleteCollection(shelf!)
      setCollections((l) => l.filter((c) => c.id !== shelf))
      setPalettes((l) => l && l.map((p) => (p.collection_id === shelf ? { ...p, collection_id: null } : p)))
      setShelf(null)
    } catch (e) { toastError(e) }
  }

  if (failed) return <Retry onRetry={load}>Your saved palettes didn’t load.</Retry>
  if (!palettes) return <div aria-busy="true" aria-label="Loading saved palettes">{[0, 1, 2].map((i) => <div key={i} className="mb-20 h-40 animate-pulse bg-sunken" />)}</div>
  if (!palettes.length && !collections.length) return <Empty title="Nothing saved yet" body="Palettes you save in the Studio are kept here, with the picture or the words they came from. Here is where they start." />

  const shown = visible(palettes, shelf, query)
  const current = collections.find((c) => c.id === shelf)
  const count = (id: string) => palettes.filter((p) => (p.collection_id ?? '') === id).length
  return (
    <>
      <div className="grid gap-4 px-[var(--gutter)] pb-6">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Collections">
          {[{ id: null, name: 'All', n: palettes.length }, ...collections.map((c) => ({ id: c.id, name: c.name, n: count(c.id) })), ...(collections.length ? [{ id: '', name: 'Unfiled', n: count('') }] : [])].map((c) => (
            <button key={c.id ?? 'all'} aria-pressed={shelf === c.id} className={`btn max-w-full ${shelf === c.id ? 'btn-solid' : ''}`} onClick={() => { setShelf(c.id); setNaming(null) }}><span className="truncate">{c.name}</span> <span className="value opacity-70">{c.n}</span></button>
          ))}
          <button className="btn btn-quiet" onClick={() => setNaming('new')}><Icon name="plus" /> New collection</button>
        </div>
        {naming && (
          <form className="flex max-w-[480px] gap-2" onSubmit={(e) => { e.preventDefault(); void nameShelf(String(new FormData(e.currentTarget).get('name'))) }} onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}>
            <input key={naming} name="name" className="field" aria-label="Collection name" maxLength={120} autoFocus placeholder="Autumn packaging" defaultValue={naming === 'rename' ? current?.name : ''} />
            <button className="btn btn-solid">{naming === 'new' ? 'Create collection' : 'Rename'}</button>
            <button type="button" className="btn btn-quiet" onClick={() => setNaming(null)}>Cancel</button>
          </form>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" className="field max-w-[340px]" aria-label="Search saved palettes" placeholder="Search names, notes or hex values" value={query} onChange={(e) => setQuery(e.target.value)} />
          {current && !naming && (
            <>
              <button className="btn btn-quiet" onClick={() => setNaming('rename')}>Rename collection</button>
              <ConfirmButton confirm="Delete it, keep the palettes" onConfirm={() => void dropShelf()}>Delete collection</ConfirmButton>
            </>
          )}
        </div>
      </div>

      {!shown.length && (
        <p className="border-t border-line px-[var(--gutter)] py-16 text-[16px] text-ink-2">
          {query ? `No saved palette matches “${query}”.` : palettes.length ? 'This collection is empty. Move a palette here with the menu beside its name.' : 'No palettes saved yet. Save one in the Studio and it appears here.'}
        </p>
      )}
      {/* Everything hangs from one line. */}
      <ul className="mt-2 grid gap-x-3.5 gap-y-14 border-t-2 border-ink px-[var(--gutter)] pb-32 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((p, i) => {
          const ref = `palette:${p.id}`
          return (
            <motion.li key={p.id} layout={reduced ? false : 'position'} transition={spring.glide} className="min-w-0">
              <Hanging colors={p.colors} index={i} sway={sway} label={`Open ${p.name} in the Studio`} onClick={() => void open(p)} />
              <div className="relative mt-9 flex gap-3">
                {p.source_thumb_url && (
                  <button className="size-16 shrink-0" aria-label={`Open the original of ${p.name}`} title="Open the original" onClick={() => void openOriginal(p)}><img src={p.source_thumb_url} alt="" loading="lazy" className="size-full object-cover" /></button>
                )}
                <div className="min-w-0 flex-1">
                  <input key={p.name} defaultValue={p.name} aria-label={`Name of ${p.name}`} maxLength={120} className="title -ml-1.5 w-full truncate rounded-[2px] bg-transparent px-1.5 py-1 text-[22px] hover:bg-sunken focus:bg-surface"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') e.currentTarget.value = p.name
                      if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                    }}
                    onBlur={(e) => {
                      const name = e.currentTarget.value.trim()
                      if (name && name !== p.name) void save(p, { name })
                      else e.currentTarget.value = p.name
                    }} />
                  <p className="truncate text-ink-2">
                    {p.source_kind ? (
                      <>{KIND[p.source_kind]}: {p.source_id ? <button className="underline underline-offset-2 hover:text-ink" onClick={() => void openOriginal(p)}>{p.source_title ?? 'open the original'}</button> : `${p.source_title ?? 'untitled'} (no longer in History)`}</>
                    ) : 'Made in the Studio'}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center *:!px-2.5 [&>:first-child]:-ml-2.5">
                <label className="btn btn-quiet cursor-pointer"><input type="checkbox" className="size-4 accent-[var(--ink)]" checked={chosen.includes(ref)} onChange={() => onPick(ref)} aria-label={`Compare ${p.name}`} /> Compare</label>
                <button className="btn btn-quiet" aria-label={`Copy the values of ${p.name}`} onClick={() => void copy(p.colors.map((c) => format.hex(c.hex)).join('\n'), `${p.colors.length} values`)}>Copy values</button>
                <button className="btn btn-quiet" aria-label={`Duplicate ${p.name}`} onClick={() => void duplicate(p)}>Duplicate</button>
                <button className="btn btn-quiet" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => remove(p)}><Icon name="trash" /></button>
              </div>
              {collections.length > 0 && (
                <select className="field mt-2" aria-label={`Collection of ${p.name}`} value={p.collection_id ?? ''} onChange={(e) => void save(p, { collection_id: e.target.value || null })}>
                  <option value="">Unfiled</option>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </motion.li>
          )
        })}
      </ul>
    </>
  )
}

export const Retry = ({ children, onRetry }: { children: string; onRetry: () => void }) => (
  <div role="alert" className="flex flex-wrap items-center gap-4 border-t border-line px-[var(--gutter)] py-10 text-[16px]">{children} <button className="btn" onClick={onRetry}><Icon name="refresh" /> Try again</button></div>
)
