import { animate, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Composer } from '@/gl/Composer'
import { cascade, curve, spring } from '@/lib/motion'
import type { Source } from '@/lib/types'
import { Band } from '@/mood/Takes'

const MAX_TILES = 48

/** Rows of equal height that always fill the stage, whatever the number of pictures. */
export function tile(n: number, w: number, h: number) {
  const rows = Math.min(n, Math.max(1, Math.round(Math.sqrt((n * h) / w))))
  const start = (row: number) => Math.round((row * n) / rows)
  return Array.from({ length: rows }, (_, row) => {
    const inRow = start(row + 1) - start(row)
    return Array.from({ length: inRow }, (_, i) => ({ x: (i * w) / inRow, y: (row * h) / rows, w: w / inRow, h: h / rows }))
  }).flat()
}
/** The same collage as one picture. Null when a server doesn't allow its pictures to be read. */
async function collage(urls: string[], w: number, h: number): Promise<string | null> {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const boxes = tile(urls.length, w, h)
  try {
    await Promise.all(urls.map(async (src, i) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.src = src
      await img.decode()
      const b = boxes[i]!
      const k = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight)
      const [sw, sh] = [b.w / k, b.h / k]
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, b.x, b.y, b.w, b.h)
    }))
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
    return blob && URL.createObjectURL(blob)
  } catch { return null }
}

/** The chosen pictures gather into a collage. When the palette is known, the collage comes apart into its colours. */
export function Stage({ images, source }: { images: string[]; source: Source | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [size, setSize] = useState<[number, number] | null>(null)
  const [picture, setPicture] = useState<string | null | undefined>(undefined)
  const [phase, setPhase] = useState<'gather' | 'pour' | 'done'>(images.length ? 'gather' : 'done')
  const [gathered, setGathered] = useState(false)
  const progress = useRef(0)
  const shown = images.slice(0, MAX_TILES)

  useLayoutEffect(() => {
    const on = () => ref.current?.clientWidth && setSize([ref.current.clientWidth, ref.current.clientHeight])
    on()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useEffect(() => {
    const el = ref.current!
    if (!shown.length || reduced) return setPicture(null)
    let live = true
    let made: string | null = null
    void collage(shown, el.clientWidth || 1000, el.clientHeight || 400).then((url) => {
      made = url
      if (live) setPicture(url)
      else if (url) URL.revokeObjectURL(url)
    })
    const t = setTimeout(() => setGathered(true), 1300)
    return () => { live = false; clearTimeout(t); if (made) URL.revokeObjectURL(made) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const colors = source?.takes[0]?.colors
  const ready = !!colors && picture !== undefined && (gathered || !picture)
  useEffect(() => { if (ready && phase === 'gather') setPhase(picture ? 'pour' : 'done') }, [ready, picture, phase])
  const run = useRef<{ stop: () => void } | null>(null)
  useEffect(() => () => run.current?.stop(), [])
  // Without WebGL the Composer never reports back: go straight to the palette.
  useEffect(() => {
    if (phase !== 'pour') return
    const t = setTimeout(() => { if (!run.current) setPhase('done') }, 2500)
    return () => clearTimeout(t)
  }, [phase])
  const pour = () => {
    run.current?.stop()
    run.current = animate(0, 1, { duration: 2, ease: curve.surge, onUpdate: (v) => { progress.current = v }, onComplete: () => setPhase('done') })
  }

  const boxes = size ? tile(shown.length, ...size) : []
  return (
    <div ref={ref} className="relative h-[clamp(320px,66vh,760px)] overflow-hidden bg-bg">
      {size && phase !== 'done' && shown.map((src, i) => {
        const b = boxes[i]!
        const turn = ((i * 47) % 50) - 25
        return (
          <motion.div key={src} className="absolute left-0 top-0" style={{ x: b.x, y: b.y, width: b.w + 0.5, height: b.h + 0.5 }}
            initial={reduced ? false : { x: b.x + (b.x + b.w / 2 - size[0] / 2) * 1.1, y: size[1] * (1.1 + ((i * 31) % 40) / 60), rotate: turn, scale: 1.25 }}
            animate={{ x: b.x, y: b.y, rotate: 0, scale: 1 }} transition={{ ...spring.heavy, delay: cascade(i, shown.length, 0.5) }}>
            {/* While the colours are read, a press passes through the pictures. */}
            <motion.img src={src} alt="" className="size-full object-cover" animate={reduced || source ? { scale: 1 } : { scale: [1, 0.86, 1] }} transition={reduced || source ? spring.glide : { duration: 1.1, ease: curve.surge, times: [0, 0.45, 1], repeat: Infinity, repeatDelay: 1.3, delay: 1.2 + ((b.x / size[0]) * 0.9 + (b.y / size[1]) * 0.5) }} />
          </motion.div>
        )
      })}
      {/* It stays underneath while the bands arrive. */}
      {phase !== 'gather' && picture && <div className="absolute inset-0"><Composer src={picture} colors={colors!.map((c) => c.hex)} progress={progress} alt="" className="size-full" onReady={pour} /></div>}
      {phase === 'done' && colors && <div className="absolute inset-0"><Band colors={colors} className="h-full" /></div>}
    </div>
  )
}
