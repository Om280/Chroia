import { useMotionValue, useMotionValueEvent } from 'framer-motion'
import { useRef } from 'react'
import { spring } from '@/lib/motion'
import { useFollow } from './wave'

/** A number that runs to its new value. */
export function Num({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const v = useMotionValue(value)
  const shown = useRef(format(value))
  useMotionValueEvent(v, 'change', (x) => { if (ref.current) ref.current.textContent = shown.current = format(x) })
  useFollow(v, value, spring.glide)
  return <span ref={ref} className={className}>{shown.current}</span>
}
