import { motion } from 'framer-motion'
import { useEffect } from 'react'
import { curve } from '@/lib/motion'
import type { PinterestStatus } from '@/lib/types'
import { Kinetic } from '@/ui/Kinetic'
import { Parting } from './Wall'

/** Coming back from Pinterest: the same parted wall, now hung with the person's own pictures, lifts off their boards. Any key, click or scroll skips it. */
export function Welcome({ status, pictures, onDone }: { status: PinterestStatus | null; pictures: string[] | null; onDone: () => void }) {
  useEffect(() => {
    if (status && !status.connected) return onDone()
    // A slow Pinterest must never leave this standing over the page.
    const t = setTimeout(onDone, !pictures ? 6000 : pictures.length ? 3400 : 1800)
    const on = ['keydown', 'pointerdown', 'wheel'] as const
    on.forEach((k) => window.addEventListener(k, onDone))
    return () => { clearTimeout(t); on.forEach((k) => window.removeEventListener(k, onDone)) }
  }, [status, pictures, onDone])
  return (
    <motion.div className="fixed inset-0 z-[60] bg-bg" exit={{ y: '-100%' }} transition={{ duration: 0.85, ease: curve.surge }}>
      <Parting urls={pictures ?? []} middle>
        <div role="status">
          {status?.connected && (pictures ? (
            <>
              <p className="display max-w-[6.5em] text-[clamp(52px,8vw,116px)]"><Kinetic text="Pinterest is connected" delay={pictures.length ? 0.7 : 0} /></p>
              {pictures.length > 0 && <p className="mt-6 text-[19px] text-ink-2"><Kinetic text={`Here are your boards${status.username ? `, ${status.username}` : ''}.`} delay={1.1} widen={false} /></p>}
            </>
          ) : <p className="title text-[26px]">Fetching your boards</p>)}
        </div>
      </Parting>
    </motion.div>
  )
}
