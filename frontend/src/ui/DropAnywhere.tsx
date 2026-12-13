import { animate, AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Composer } from '@/gl/Composer'
import { finishIngest, ingestImage, useIngest } from '@/state/ingest'

/** Drop or paste an image on any page. While it is read the picture fills the screen, then settles into its palette. */
export function DropAnywhere() {
  const go = useNavigate()
  const [over, setOver] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFile(e)) { depth.current++; setOver(true) } }
    const leave = (e: DragEvent) => { if (hasFile(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } }
    const drag = (e: DragEvent) => { if (hasFile(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return
      e.preventDefault()
      depth.current = 0
      setOver(false)
      void ingestImage(e.dataTransfer?.files[0], go)
    }
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (file) void ingestImage(file, go)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [go])

  return (
    <>
      <AnimatePresence>
        {over && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="pointer-events-none fixed inset-0 z-[80] flex items-end bg-ink p-[var(--gutter)] text-invert">
            <p className="display text-[clamp(44px,9vw,150px)]">Let go to read its colours</p>
          </motion.div>
        )}
      </AnimatePresence>
      <Reading />
    </>
  )
}

function Reading() {
  const { stage, preview, source } = useIngest()
  const reduced = useReducedMotion()
  const progress = useRef(0)
  const colors = source?.takes[0]?.colors.map((c) => c.hex)

  useEffect(() => {
    if (stage === 'reading') progress.current = 0
    if (stage !== 'composing') return
    if (reduced) return finishIngest()
    const c = animate(0, 1, { duration: 1.5, delay: 0.25, ease: [0.6, 0, 0.2, 1], onUpdate: (v) => { progress.current = v }, onComplete: () => setTimeout(finishIngest, 120) })
    return () => c.stop()
  }, [stage, reduced])

  return (
    <AnimatePresence>
      {preview && (
        <motion.div key={preview} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.35 } }} transition={{ duration: 0.2 }} className="fixed inset-0 z-[85] overflow-hidden bg-ink" role="status">
          {!colors && <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />}
          {colors && <Composer src={preview} colors={colors} progress={progress} alt="Your picture settling into its palette" className="absolute inset-0" />}
          {stage === 'reading' && (
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 bg-gradient-to-t from-black/70 to-transparent p-[var(--gutter)] pt-40 text-white">
              <p className="display text-[clamp(36px,6vw,96px)]">Reading the picture</p>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
