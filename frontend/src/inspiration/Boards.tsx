import { motion, useReducedMotion } from 'framer-motion'
import { spring } from '@/lib/motion'
import type { Board } from '@/lib/types'

export const coverUrls = (b: Board) => [...new Set([b.cover_url, ...b.thumbnail_urls].filter((u): u is string => !!u))]

/** One large picture and up to three small ones, from the board's own cover and thumbnails. They settle into place, each with its own weight. */
export function Cover({ board }: { board: Board }) {
  const reduced = useReducedMotion()
  const urls = coverUrls(board).slice(0, 4)
  const img = (u: string, i: number) => (
    <span key={u} className="block min-h-0 overflow-hidden bg-sunken">
      <motion.img src={u} alt="" loading="lazy" data-cover={i === 0 || undefined} className="size-full object-cover" variants={reduced ? {} : { away: { scale: 1.5, y: `${18 + i * 9}%` }, home: { scale: 1, y: '0%' }, near: { scale: 1.07 + i * 0.03 } }} transition={{ ...spring.heavy, delay: i * i * 0.012 }} />
    </span>
  )
  if (!urls.length) return <span className="flex size-full items-end bg-sunken p-4 text-ink-2">No pictures yet</span>
  const [first, ...rest] = urls
  return (
    <span className={`grid size-full gap-[3px] ${rest.length ? 'grid-cols-[2.4fr_1fr]' : ''}`}>
      {img(first!, 0)}
      {rest.length > 0 && <span className="grid min-h-0 gap-[3px]" style={{ gridTemplateRows: `repeat(${rest.length}, minmax(0, 1fr))` }}>{rest.map((u, i) => img(u, i + 1))}</span>}
    </span>
  )
}

export const pinCount = (n: number | null) => (n == null ? 'Pins' : `${n.toLocaleString('en-GB')} ${n === 1 ? 'Pin' : 'Pins'}`)

const SPAN = ['lg:col-span-4', 'lg:col-span-2', 'lg:col-span-2', 'lg:col-span-4', 'lg:col-span-6']

export function Boards({ boards, busy, onOpen, onWhole }: { boards: Board[]; busy: boolean; onOpen: (b: Board, cover: Element | null) => void; onWhole: (b: Board) => void }) {
  return (
    <ul className="grid gap-x-3.5 gap-y-10 px-[var(--gutter)] sm:grid-cols-2 lg:grid-cols-6" aria-busy={busy}>
      {boards.map((b, i) => (
        <li key={b.id} className={`min-w-0 ${SPAN[i % SPAN.length]}`}>
          <motion.button className="group block w-full text-left" initial="away" whileInView="home" whileHover="near" whileFocus="near" viewport={{ once: true, amount: 0.2 }} whileTap={{ scale: 0.985 }} transition={spring.snap} onClick={(e) => onOpen(b, e.currentTarget.querySelector('[data-cover]'))}>
            <span className="block h-[clamp(240px,33vw,520px)] overflow-hidden"><Cover board={b} /></span>
            <span className="title mt-3 block text-[clamp(22px,2.2vw,32px)] decoration-[1.5px] underline-offset-4 [overflow-wrap:anywhere] group-hover:underline">{b.name}</span>
          </motion.button>
          <div className="mt-1 flex items-center justify-between gap-3 text-ink-2">
            <p>{pinCount(b.pin_count)}{b.privacy === 'SECRET' && ', secret'}</p>
            <button className="btn btn-quiet -mr-3.5" aria-label={`Use the whole board ${b.name}`} disabled={b.pin_count === 0} onClick={() => onWhole(b)}>Use whole board</button>
          </div>
        </li>
      ))}
      {busy && !boards.length && Array.from({ length: 5 }, (_, i) => <li key={i} className={`animate-pulse ${SPAN[i]}`}><div className="h-[clamp(240px,33vw,520px)] bg-sunken" /><div className="mt-3 h-6 w-1/2 bg-sunken" /></li>)}
    </ul>
  )
}
