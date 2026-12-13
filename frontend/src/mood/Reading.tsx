import type { ReactNode } from 'react'
import { oklchToHex } from '@/lib/color'
import type { VibeBrief } from '@/lib/types'

/** Said plainly, and before the colours are discussed. Null when the words were well understood. */
export function doubt(b: VibeBrief): string | null {
  if (!b.matched.length) return 'None of these words were recognised, so this is a guess. Name a place, a time of day, the weather, a material or a colour to steer it.'
  return b.confidence < 0.4 ? 'Only a little of this was understood, so take it as a loose reading. Another concrete word or two will steer it.' : null
}

const HARMONY: Record<VibeBrief['harmony'], string> = {
  analogous: 'Analogous: neighbouring hues', complementary: 'Complementary: opposite hues', split: 'Split: one hue against two', triadic: 'Triadic: three hues evenly apart',
  tetradic: 'Tetradic: two pairs of opposites', monochromatic: 'Monochromatic: one hue', free: 'Free: no fixed relation',
}
const warmth = (t: number) => (t > 0.45 ? 'Warm' : t > 0.12 ? 'Slightly warm' : t < -0.45 ? 'Cool' : t < -0.12 ? 'Slightly cool' : 'Neither warm nor cool')

export function Reading({ brief }: { brief: VibeBrief }) {
  const mid = (brief.brightness[0] + brief.brightness[1]) / 2
  const L = Math.min(0.8, Math.max(0.45, mid))
  const C = Math.max(0.07, (brief.saturation[0] + brief.saturation[1]) / 2)
  const tone = (h: number) => oklchToHex(L, C, h)
  const lead = brief.hues[0]?.center ?? 60
  return (
    <section aria-labelledby="read" className="px-[var(--gutter)] py-16 md:py-24">
      <h2 id="read" className="title mb-10 scroll-mt-24 text-[clamp(28px,3.4vw,48px)]">How your words were read</h2>
      <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          {brief.matched.length > 0 ? (
            <dl>
              {brief.matched.map((m, i) => (
                <div key={i} className="grid gap-x-6 border-t border-line py-3.5 sm:grid-cols-2">
                  <dt className="title text-[20px]">{m.term}</dt>
                  <dd className="text-[15px] text-ink-2 sm:pt-0.5">{m.effect}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="max-w-[46ch] border-t border-line pt-4 text-[15px] text-ink-2">No word here is in CHROIA’s vocabulary.</p>}
          <p className="mt-5 text-ink-3">{brief.engine === 'llm' ? 'Read by a language model. ' : ''}Change a word above and compose again to see what it does.</p>
        </div>
        <div className="grid content-start gap-10 sm:grid-cols-[168px_minmax(0,1fr)]">
          <figure>
            <Wheel hues={brief.hues} tone={(h) => oklchToHex(0.68, Math.max(0.11, C), h)} />
            <figcaption className="mt-3 text-ink-2">{brief.hues.length ? brief.hues.map((h) => h.label).join(', ') : 'No particular hue'}</figcaption>
          </figure>
          <dl className="grid content-start gap-5">
            <Range label="Lightness" value={brief.brightness.map((v) => `${Math.round(v * 100)}`).join(' to ')} from={brief.brightness[0]} to={brief.brightness[1]} track="linear-gradient(to right, #000, #fff)" />
            <Range label="Chroma" value={brief.saturation.map((v) => v.toFixed(2)).join(' to ')} from={brief.saturation[0] / 0.4} to={brief.saturation[1] / 0.4} track={`linear-gradient(to right, ${[0, 0.1, 0.2, 0.3, 0.4].map((c) => oklchToHex(L, c, lead)).join(', ')})`} />
            <Range label="Temperature" value={warmth(brief.temperature)} plain from={(brief.temperature + 1) / 2} to={(brief.temperature + 1) / 2} track={`linear-gradient(to right, ${tone(250)}, ${oklchToHex(L, 0, 0)}, ${tone(60)})`} />
            <Fact label="Harmony">{HARMONY[brief.harmony] ?? brief.harmony}</Fact>
            <Fact label="Contrast">{brief.contrast[0]!.toUpperCase() + brief.contrast.slice(1)}</Fact>
            {brief.moods.length > 0 && <Fact label="Mood">{brief.moods.join(', ')}</Fact>}
          </dl>
        </div>
      </div>
    </section>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-6 border-t border-line pt-2.5"><dt className="text-ink-2">{label}</dt><dd className="text-right">{children}</dd></div>
)

function Range({ label, value, from, to, track, plain }: { label: string; value: string; from: number; to: number; track: string; plain?: boolean }) {
  return (
    <div>
      <div className="mb-2 flex justify-between gap-6"><dt className="text-ink-2">{label}</dt><dd className={plain ? '' : 'value'}>{value}</dd></div>
      <div className="relative h-2.5" style={{ background: track }} aria-hidden>
        <span className="absolute -inset-y-1 min-w-1.5 border-2 border-ink" style={{ left: `${from * 100}%`, width: `${Math.max(0, to - from) * 100}%`, translate: from === to ? '-50%' : undefined }} />
      </div>
    </div>
  )
}

const at = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180
  return `${(84 + r * Math.cos(a)).toFixed(2)} ${(84 + r * Math.sin(a)).toFixed(2)}`
}
/** Only the hues that were asked for are coloured. */
function Wheel({ hues, tone }: { hues: VibeBrief['hues']; tone: (h: number) => string }) {
  return (
    <svg viewBox="0 0 168 168" className="size-[168px]" role="img" aria-label={hues.length ? `Hues: ${hues.map((h) => `${h.label} around ${Math.round(h.center)} degrees`).join(', ')}` : 'No particular hue'}>
      <circle cx="84" cy="84" r="66" fill="none" stroke="var(--line)" strokeWidth="1.5" />
      {hues.map((h, i) => {
        const span = Math.min(350, Math.max(8, h.width))
        return <path key={i} d={`M ${at(h.center - span / 2, 66)} A 66 66 0 ${span > 180 ? 1 : 0} 1 ${at(h.center + span / 2, 66)}`} fill="none" stroke={tone(h.center)} strokeWidth={10 + 22 * Math.min(1, h.weight)} />
      })}
    </svg>
  )
}
