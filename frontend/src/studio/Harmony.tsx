import { api } from '@/lib/api'
import type { Scheme } from '@/lib/types'
import { useStudio } from '@/state/studio'
import { Strip } from '@/ui/controls'
import { Retry } from './Retry'
import { apply, applyHarmony, useRemote, useSelected } from './util'

const SCHEMES: { scheme: Scheme; title: string; note: string }[] = [
  { scheme: 'complementary', title: 'Complementary', note: 'The opposite hue. The strongest contrast.' },
  { scheme: 'split', title: 'Split complementary', note: 'Both neighbours of the opposite. Contrast with less tension.' },
  { scheme: 'analogous', title: 'Analogous', note: 'Hues side by side. Calm and continuous.' },
  { scheme: 'triadic', title: 'Triadic', note: 'Three hues evenly apart. Lively and balanced.' },
  { scheme: 'tetradic', title: 'Tetradic', note: 'Two opposite pairs. Rich; let one lead.' },
  { scheme: 'monochromatic', title: 'Monochromatic', note: 'One hue from light to dark.' },
]

export function Harmony() {
  const colors = useStudio((s) => s.colors)
  const base = useSelected()
  const count = colors.length
  const { data, error, loading, retry } = useRemote(`${base.hex} ${count}`, () => Promise.all(SCHEMES.map(({ scheme }) => api.harmony({ base: base.hex, scheme, count }))))
  const locked = colors.filter((c) => c.locked && c.id !== base.id).length
  return (
    <div>
      <p className="mb-4 flex gap-3 text-ink-2">
        <span className="tint mt-0.5 size-9 shrink-0" style={{ background: base.hex }} />
        <span>Built on the selected colour. It stays{locked ? `, and so ${locked === 1 ? 'does the locked one' : `do the ${locked} locked ones`}` : ' where it is'}.</span>
      </p>
      {error && <div className="mb-4"><Retry message={error} onRetry={retry} /></div>}
      <ul className={`transition-opacity ${loading && data ? 'opacity-60' : ''}`}>
        {SCHEMES.map(({ scheme, title, note }, i) => {
          const hexes = data?.[i]?.colors
          const result = hexes && applyHarmony(colors, colors.indexOf(base), hexes)
          const same = result?.every((c, k) => c.hex === colors[k]!.hex)
          return (
            <li key={scheme}>
              <button disabled={!result} onClick={(e) => result && apply(result, {}, e.currentTarget)} className="group/s block w-full py-2.5 text-left disabled:cursor-default">
                {result ? <Strip colors={result} className="h-10 transition-transform duration-150 group-active/s:scale-[.985]" /> : <span className={`block h-10 bg-sunken ${loading ? 'animate-pulse' : ''}`} />}
                <span className="mt-1.5 flex items-baseline justify-between gap-2"><span className="font-[560]">{title}</span>{result && <span className={`text-[13px] text-ink-2 ${same ? '' : 'opacity-0 group-hover/s:opacity-100 group-focus-visible/s:opacity-100'}`}>{same ? 'In use' : 'Use this'}</span>}</span>
                <span className="block text-[13px] text-ink-2">{note}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
