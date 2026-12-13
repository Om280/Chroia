import { motion, useReducedMotion } from 'framer-motion'
import { cascade, curve } from '@/lib/motion'

interface Props { text: string; delay?: number; className?: string; span?: number; /** Animates the width axis, which costs layout per frame: hero headings only. */ widen?: boolean; /** Wait until it scrolls into view. */ inView?: boolean }

/** Letters rise out of a mask while the typeface opens along its width axis. For page-size headings. */
export function Kinetic({ text, delay = 0, className, span = 0.34, inView, widen = !inView }: Props) {
  const reduced = useReducedMotion()
  const words = text.split(' ')
  const total = text.replaceAll(' ', '').length
  const hide = reduced ? { opacity: 0 } : { y: '115%', rotate: 7, ...(widen && { fontStretch: '75%' }) }
  const show = (d: number) =>
    reduced
      ? { opacity: 1 }
      : { y: '0%', rotate: 0, ...(widen && { fontStretch: '118%' }), transition: { duration: 1.15, ease: curve.land, delay: d, fontStretch: { duration: 1.5, ease: curve.surge, delay: d * 0.5 } } }
  let n = 0
  return (
    <motion.span className={`block ${className ?? ''}`} initial="hide" {...(inView ? { whileInView: 'show', viewport: { once: true, amount: 0.4 } } : { animate: 'show' })}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((word, w) => (
          <span key={w}>
            {/* The padding keeps descenders inside the mask without changing the line height. */}
            <span className="-mx-[0.05em] -my-[0.16em] inline-block overflow-hidden whitespace-nowrap px-[0.05em] py-[0.16em] align-bottom">
              {[...word].map((ch, c) => (
                <motion.span key={c} className="inline-block origin-bottom-left" variants={{ hide, show }} custom={delay + cascade(n++, total, span)}>{ch}</motion.span>
              ))}
            </span>
            {w < words.length - 1 && ' '}
          </span>
        ))}
      </span>
    </motion.span>
  )
}
