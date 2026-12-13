import { motion } from 'framer-motion'
import { cascade, curve } from '@/lib/motion'

/** A sentence rising word by word over the field, which already holds it. Words stay whole, so lines break where the field breaks them. */
export function Arrival({ text, className, onDone }: { text: string; className: string; onDone: () => void }) {
  const words = text.split(' ')
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap ${className}`}>
      {words.map((word, i) => (
        <span key={i}>
          <span className="-mx-[0.05em] -my-[0.16em] inline-block overflow-hidden px-[0.05em] py-[0.16em] align-bottom">
            <motion.span className="inline-block origin-bottom-left" initial={{ y: '118%', rotate: 6 }} animate={{ y: '0%', rotate: 0 }}
              transition={{ duration: 0.62, ease: curve.land, delay: cascade(i, words.length, 0.36) }} onAnimationComplete={i === words.length - 1 ? onDone : undefined}>{word}</motion.span>
          </span>
          {i < words.length - 1 && ' '}
        </span>
      ))}
    </div>
  )
}
