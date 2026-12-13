import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import type { Source } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { ConfirmButton, Strip } from '@/ui/controls'
import { toastError } from '@/ui/toast'
import { Empty } from './Empty'
import { dayLabel } from './logic'
import { Retry } from './Saved'
import { useSentinel } from './useSentinel'

const what = (s: Source) =>
  s.kind === 'image' ? 'Image' : s.kind === 'vibe' ? 'Mood' : `${s.pinterest?.sample ? 'Sample board' : 'Pinterest'}, ${s.pinterest?.used ?? 0} ${s.pinterest?.used === 1 ? 'Pin' : 'Pins'}`

export function History({ chosen, onPick }: { chosen: string[]; onPick: (ref: string) => void }) {
  const go = useNavigate()
  const [items, setItems] = useState<Source[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [state, setState] = useState<'busy' | 'ready' | 'failed'>('busy')
  const loading = useRef(false)

  const load = async (before: string | null) => {
    if (loading.current) return
    loading.current = true
    setState('busy')
    try {
      const page = await api.history(before)
      setItems((l) => (before ? [...l, ...page.items.filter((i) => !l.some((x) => x.id === i.id))] : page.items))
      setNext(page.next)
      setState('ready')
    } catch { setState('failed') } finally { loading.current = false }
  }
  useEffect(() => { void load(null) }, [])
  const end = useSentinel<HTMLDivElement>(state === 'ready' && !!next, () => void load(next))

  const remove = async (s: Source) => {
    try {
      await api.deleteSource(s.id)
      setItems((l) => l.filter((x) => x.id !== s.id))
      if (chosen.includes(`source:${s.id}`)) onPick(`source:${s.id}`)
    } catch (e) { toastError(e) }
  }

  if (state === 'ready' && !items.length && !next) return <Empty title="No history yet" body="Every palette CHROIA composes is listed here by day, so you can go back to one you didn’t save." />
  const days = [...new Set(items.map((s) => dayLabel(s.created_at)))]
  return (
    <div className="px-[var(--gutter)] pb-28">
      {days.map((day) => (
        <section key={day} aria-label={day} className="grid grid-cols-[minmax(0,1fr)] gap-x-8 border-t border-line pt-4 lg:grid-cols-[180px_minmax(0,1fr)]">
          <h2 className="title self-start bg-bg pb-3 text-[22px] lg:sticky lg:top-[calc(var(--nav-h)+16px)]">{day}</h2>
          <ul>
            {items.filter((s) => dayLabel(s.created_at) === day).map((s) => (
              <li key={s.id} className="mb-9">
                <button className="flex w-full" aria-label={`Open ${s.title} in the Studio`} onClick={() => { useStudio.getState().openSource(s); void go('/studio') }}>
                  {s.thumb_url && <img src={s.thumb_url} alt="" loading="lazy" className="h-[124px] w-[clamp(88px,14vw,180px)] shrink-0 object-cover" />}
                  <span className="flex h-[124px] min-w-0 flex-1 flex-col">
                    {s.takes.map((t, i) => <Strip key={t.id} colors={t.colors} className={i ? 'h-3 shrink-0' : 'flex-1'} />)}
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2">
                  <div className="min-w-0 flex-1 basis-[240px]">
                    <p className="truncate text-[16px] font-[550]">{s.title}</p>
                    <p className="text-ink-2">
                      {what(s)} at {new Date(s.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      {s.pinterest?.board_id && <>. <Link className="underline underline-offset-2 hover:text-ink" to={`/inspiration?board=${encodeURIComponent(s.pinterest.board_id)}`}>See the board</Link></>}
                    </p>
                  </div>
                  <label className="btn btn-quiet cursor-pointer"><input type="checkbox" className="size-4 accent-[var(--ink)]" checked={chosen.includes(`source:${s.id}`)} onChange={() => onPick(`source:${s.id}`)} aria-label={`Compare ${s.title}`} /> Compare</label>
                  <ConfirmButton confirm="Delete for good" onConfirm={() => void remove(s)}>Delete</ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {state === 'busy' && <div role="status" aria-label="Loading history" className="grid gap-9 lg:ml-[212px]">{[0, 1, 2].slice(items.length ? 2 : 0).map((i) => <div key={i} className="h-[124px] animate-pulse bg-sunken" />)}</div>}
      {state === 'failed' && <Retry onRetry={() => void load(items.length ? next : null)}>History didn’t load.</Retry>}
      <div ref={end}>{state === 'ready' && next && <button className="btn" onClick={() => void load(next)}>Show older palettes</button>}</div>
    </div>
  )
}
