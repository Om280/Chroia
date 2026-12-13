import { useMemo, useState } from 'react'
import { namePalette } from '@/lib/names'
import { useStudio } from '@/state/studio'
import { Icon } from '@/ui/Icon'
import { nearestCluster, useHover, useSelected } from './util'

/** Further than this in OKLab and the colour no longer comes from the picture. */
const FAR = 0.14

/** The picture with a marker where each palette colour lives. */
export function Origin({ onClose }: { onClose: () => void }) {
  const { source, colors, select } = useStudio()
  const [broken, setBroken] = useState(false)
  const [ratio, setRatio] = useState(() => { const i = source?.analysis?.images[0]; return i?.height ? i.width / i.height : 1.5 })
  const names = useMemo(() => namePalette(colors), [colors])
  const hover = useHover((s) => s.id)
  const current = useSelected().id
  const clusters = source?.analysis?.clusters ?? []
  const spots = useMemo(() => colors.map((c) => nearestCluster(c.hex, clusters)), [colors, clusters])
  if (!source?.thumb_url) return null
  const focus = hover ?? current
  const i = colors.findIndex((c) => c.id === focus)
  const found = spots[i] && spots[i].distance <= FAR ? spots[i] : null
  return (
    <section aria-label="Origin" className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-0 flex-1 items-center justify-center p-5 [container-type:size] max-lg:p-2">
        {broken ? <p className="text-ink-2">The picture is no longer stored. The palette is unaffected.</p> : (
          <div className="relative" style={{ aspectRatio: ratio, width: `min(100cqw, ${100 * ratio}cqh)` }}>
            <img src={source.thumb_url} alt={source.title} className="absolute inset-0 size-full object-cover" onError={() => setBroken(true)} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
            {colors.map((c, k) => {
              const s = spots[k]
              if (!s || s.distance > FAR) return null
              const on = c.id === focus
              return (
                <button
                  key={c.id} aria-label={`${names[k]} in the picture`} onClick={() => select(c.id)} onPointerEnter={() => useHover.setState({ id: c.id })} onPointerLeave={() => useHover.setState({ id: null })}
                  className={`tint absolute size-6 max-sm:size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/.5),0_2px_8px_rgb(0_0_0/.35)] after:absolute after:-inset-2.5 ${on ? 'z-10' : ''}`}
                  style={{ left: `${s.cluster.x * 100}%`, top: `${s.cluster.y * 100}%`, background: c.hex, scale: on ? '1.6' : '1', transition: 'scale 180ms var(--ease-out), background-color 420ms var(--ease-out)' }}
                />
              )
            })}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-2">
        <p className="min-w-0 flex-1 text-ink-2"><span className="font-[560] text-ink">{names[i]}</span>{found ? ` is about ${Math.max(1, Math.round(found.cluster.weight * 100))}% of the picture.` : ' isn’t in the picture any more.'}</p>
        <a className="btn btn-quiet btn-icon" href={source.thumb_url} target="_blank" rel="noreferrer" aria-label="Open the picture in a new tab" title="Open the picture"><Icon name="external" /></a>
        <button className="btn btn-quiet btn-icon -mr-2" aria-label="Close the picture" onClick={onClose}><Icon name="close" /></button>
      </div>
    </section>
  )
}
