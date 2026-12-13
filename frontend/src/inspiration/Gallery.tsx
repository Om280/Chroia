import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import type { Board, Pin, Source } from '@/lib/types'
import { Segmented } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { Boards, coverUrls, pinCount } from './Boards'
import { problemOf } from './errors'
import { Notice } from './Notice'
import type { Arrival } from './PinGrid'
import { PinList } from './PinList'
import { Result } from './Result'
import { composeBody, EMPTY, type Selection, type Target } from './selection'
import { Tray, type Settings } from './Tray'
import { usePages } from './usePages'
import { Wall } from './Wall'

function useDebounced(value: string, ms: number) {
  const [v, set] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => set(value), value ? ms : 0)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

interface Job { target: Target; title: string; images: string[]; source: Source | null; error: unknown }
const MODES = [{ value: 'boards', label: 'Boards' }, { value: 'pins', label: 'Pins' }] as const

/* Everything from Pinterest lives in this component's memory and goes when the page does: it may not be stored. */
export function Gallery({ header, onPictures }: { header: ReactNode; /** The wall's pictures once the first boards are in, or none. */ onPictures: (urls: string[]) => void }) {
  const [params, setParams] = useSearchParams()
  const boardId = params.get('board')
  const sourceId = params.get('source')
  const [mode, setMode] = useState<'boards' | 'pins'>('boards')
  const [typed, setTyped] = useState({ boards: '', pins: '' })
  const boardQuery = useDebounced(typed.boards.trim(), 350)
  const pinQuery = useDebounced(typed.pins.trim(), 350)
  const boards = usePages<Board>(boardQuery, (bookmark) => api.pinterest.boards({ bookmark, q: boardQuery }))
  const [selection, setSelection] = useState<Selection>(EMPTY)
  const [settings, setSettings] = useState<Settings>({ count: 6, fidelity: 1 })
  const [job, setJob] = useState<Job | null>(null)
  const [opened, setOpened] = useState<Board | null>(null)
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const [wall, setWall] = useState<string[]>([])
  const shown = useRef<Pin[]>([])
  const run = useRef(0)

  // The wall keeps the pictures it opened with while someone searches.
  if (!wall.length && boards.items.length) {
    const pictures = [...new Set(boards.items.flatMap(coverUrls))]
    if (pictures.length) setWall(pictures)
  }
  useEffect(() => { if (!boards.busy) onPictures(wall) }, [boards.busy, wall, onPictures])
  const board = [opened, ...boards.items].find((b) => b?.id === boardId) ?? null
  const working = !!job && !job.source
  const showResult = working || !!sourceId
  const view = showResult ? 'result' : boardId ? `board:${boardId}` : 'boards'

  // Each view keeps its own scroll position, so going back lands where you left.
  const scrolls = useRef(new Map<string, number>())
  const last = useRef(view)
  const remember = () => scrolls.current.set(last.current, window.scrollY)
  useLayoutEffect(() => {
    if (last.current === view) return
    last.current = view
    window.scrollTo(0, view === 'result' ? 0 : scrolls.current.get(view) ?? 0)
  }, [view])

  const compose = async (target: Target, title: string, images: string[]) => {
    const id = ++run.current
    remember()
    setJob({ target, title, images, source: null, error: null })
    try {
      const source = await api.pinterestSource(composeBody(target, settings))
      if (id !== run.current) return
      setJob({ target, title, images, source, error: null })
      setParams((p) => { p.set('source', source.id); return p })
    } catch (error) {
      if (id === run.current) setJob({ target, title, images, source: null, error })
    }
  }
  const urls = (pins: Pin[]) => pins.flatMap((p) => (p.analysable && p.image_url ? [p.image_url] : []))
  const composePins = (pins: Pin[]) => void compose({ pins }, pins.length === 1 ? 'Reading 1 Pin' : `Reading ${pins.length} Pins`, urls(pins))
  const composeBoard = (b: Pick<Board, 'id' | 'name'>, images: string[]) => void compose({ board_id: b.id }, `Reading ${b.name}`, images)

  const leave = () => {
    run.current++
    setJob(null)
    if (sourceId) setParams((p) => { p.delete('source'); return p })
  }
  // A reload or a shared link has the source's id but not the pictures.
  useEffect(() => {
    if (!sourceId || job?.source?.id === sourceId) return
    let live = true
    const blank = { target: { pins: [] }, title: 'Opening this palette', images: [], source: null, error: null }
    setJob(blank)
    api.source(sourceId).then((source) => live && setJob({ ...blank, source }), (error) => live && setJob({ ...blank, title: 'This palette didn’t open', error }))
    return () => { live = false }
  }, [sourceId]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (b: Board, cover: Element | null) => {
    remember()
    setArrival(cover ? { src: cover.getAttribute('src')!, rect: cover.parentElement!.getBoundingClientRect() } : null)
    setOpened(b)
    setParams({ board: b.id })
  }
  // A cover only travels from the click that opened its board, never again on the way forward.
  useEffect(() => { if (!boardId) setArrival(null) }, [boardId])
  const list = { selection, setSelection, onOne: (p: Pin) => composePins([p]), onShown: (p: Pin[]) => { shown.current = p } }
  const here = board ?? (boardId ? { id: boardId, name: 'this board', pin_count: null } : null)

  return (
    <>
      {showResult && job && <Result title={job.title} images={job.images} source={job.source} error={job.error} onRetry={() => (sourceId ? window.location.reload() : void compose(job.target, job.title, job.images))} onBack={leave} />}

      <div hidden={view !== 'boards'} className="pb-40">
        <div className={`mb-8 flex flex-col ${wall.length || boards.busy ? 'h-[calc(100dvh-var(--nav-h)-128px)] min-h-[480px]' : ''}`}>
          {(wall.length > 0 || boards.busy) && <Wall urls={wall} />}
          {header}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-[var(--gutter)] pb-8">
          <Segmented label="Search in" value={mode} options={MODES} onChange={setMode} className="w-full sm:w-[180px]" />
          <div className="relative min-w-0 flex-1 sm:max-w-[420px]">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input type="search" className="field !h-9 !pl-9" aria-label={mode === 'boards' ? 'Search your boards' : 'Search your Pins'} placeholder={mode === 'boards' ? 'Search your boards' : 'Search your Pins'} value={typed[mode]} onChange={(e) => setTyped({ ...typed, [mode]: e.target.value })} />
          </div>
          {mode === 'boards' && <button className="btn btn-quiet btn-icon" aria-label="Refresh the boards" title="Refresh" disabled={boards.busy} onClick={() => void boards.reload()}><Icon name="refresh" /></button>}
        </div>
        {mode === 'boards' ? (
          <>
            {!!boards.error && <div className="mb-8"><Notice problem={problemOf(boards.error)} onRetry={() => void (boards.items.length && boards.bookmark ? boards.more() : boards.reload())} /></div>}
            <div className={`transition-opacity duration-200 ${boards.busy && boards.items.length ? 'opacity-60' : ''}`}>
              <Boards boards={boards.items} busy={boards.busy} onOpen={open} onWhole={(b) => composeBoard(b, coverUrls(b))} />
            </div>
            {!boards.busy && !boards.error && !boards.items.length && <p className="border-t border-line px-[var(--gutter)] py-14 text-[16px] text-ink-2">{boardQuery ? `No board matches “${boardQuery}”.` : 'There are no boards here yet. Make one on Pinterest, then refresh.'}</p>}
            {boards.bookmark && <div className="flex justify-center pt-12"><button className="btn" disabled={boards.busy} onClick={boards.more}>{boards.busy ? 'Loading more boards' : 'Load more boards'}</button></div>}
          </>
        ) : view === 'boards' && (pinQuery ? (
          <PinList {...list} listKey={pinQuery} load={(b) => api.pinterest.searchPins(pinQuery, b)} heading={<h2 className="title text-[24px] [overflow-wrap:anywhere]">Pins matching “{pinQuery}”</h2>} empty={`None of your Pins match “${pinQuery}”.`} />
        ) : <p className="border-t border-line px-[var(--gutter)] py-14 text-[16px] text-ink-2">Type a word to find it across all your Pins.</p>)}
      </div>

      {boardId && (
        <div hidden={showResult} className="pb-64 pt-6 lg:pb-40">
          <PinList key={boardId} {...list} arrival={arrival} listKey={boardId} load={(b) => api.pinterest.pins(boardId, b)} empty="This board has no Pins yet."
            heading={
              <>
                <button className="btn btn-quiet -ml-3.5 mb-2" onClick={() => { remember(); setParams({}) }}><Icon name="back" /> All boards</button>
                <h2 className="display text-[clamp(34px,4.6vw,72px)] [overflow-wrap:anywhere]">{board?.name ?? 'Board'}</h2>
                <p className="mt-2.5 text-[15px] text-ink-2">{[board && pinCount(board.pin_count), board?.description].filter(Boolean).join('. ')}{board?.url && <> <a className="inline-flex items-center gap-1 underline underline-offset-2" href={board.url} target="_blank" rel="noreferrer">See it on Pinterest <Icon name="external" size={13} /></a></>}</p>
              </>
            } />
        </div>
      )}

      {!showResult && (here || selection.pins.length > 0) && (
        <Tray selection={selection} setSelection={setSelection} board={here} settings={settings} setSettings={setSettings}
          onCompose={() => (selection.pins.length ? composePins(selection.pins) : here && composeBoard(here, urls(shown.current)))} />
      )}
    </>
  )
}
