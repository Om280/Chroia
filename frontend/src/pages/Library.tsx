import { motion } from 'framer-motion'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { compareHref } from '@/dna/sides'
import { History } from '@/library/History'
import { pick } from '@/library/logic'
import { Saved } from '@/library/Saved'
import { spring } from '@/lib/motion'
import { Segmented } from '@/ui/controls'
import { Kinetic } from '@/ui/Kinetic'

const TABS = [{ value: 'saved', label: 'Saved' }, { value: 'history', label: 'History' }] as const

export default function Library() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'history' ? 'history' : 'saved'
  const [chosen, setChosen] = useState<string[]>([])
  const onPick = (ref: string) => setChosen((c) => pick(c, ref))
  return (
    <div className="min-h-dvh pt-[var(--nav-h)]">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-[var(--gutter)] pb-8 pt-8">
        <h1 className="display -ml-[0.05em] text-[clamp(64px,15vw,280px)] !leading-[0.86]"><Kinetic text="Library" /></h1>
        <Segmented label="Library section" value={tab} options={TABS} onChange={(v) => setParams(v === 'history' ? { tab: v } : {}, { replace: true })} className="w-full sm:w-[260px]" />
      </header>
      {tab === 'saved' ? <Saved chosen={chosen} onPick={onPick} /> : <History chosen={chosen} onPick={onPick} />}
      {chosen.length > 0 && (
        <motion.div initial={{ y: '110%' }} animate={{ y: 0 }} transition={spring.glide} role="region" aria-label="Compare" className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 border-t border-line bg-bg px-[var(--gutter)] py-3">
          <p>{chosen.length === 1 ? 'Choose one more to compare' : 'Two palettes chosen'}</p>
          <div className="flex gap-2">
            <button className="btn btn-quiet" onClick={() => setChosen([])}>Clear</button>
            {chosen.length === 2 && <Link className="btn btn-solid" to={compareHref(chosen[0]!, chosen[1]!)}>Compare in DNA</Link>}
          </div>
        </motion.div>
      )}
    </div>
  )
}
