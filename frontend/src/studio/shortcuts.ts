import { useEffect } from 'react'
import { format } from '@/lib/color'
import { endGesture, useStudio } from '@/state/studio'
import { copy } from '@/ui/toast'
import { regenerate, removeColour, selected } from './util'

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }

export function handleShortcut(e: KeyboardEvent) {
  const el = e.target instanceof Element ? e.target : null
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return
  if (el?.closest('input:not([type=range]), textarea, select, [contenteditable]')) return
  const s = useStudio.getState()
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo() }
    if (key === 'y') { e.preventDefault(); s.redo() }
    return
  }
  const current = selected()
  const i = s.colors.indexOf(current)
  const step = STEP[e.key]
  if (step) {
    if (el?.closest('input')) return
    e.preventDefault()
    const to = i + step
    if (to < 0 || to >= s.colors.length) return
    if (e.altKey) {
      const next = [...s.colors]
      next.splice(i, 1)
      next.splice(to, 0, current)
      endGesture()
      s.reorder(next)
      endGesture()
      s.select(current.id)
    } else {
      const id = s.colors[to]!.id
      s.select(id)
      if (document.activeElement?.closest('[data-col]')) document.querySelector<HTMLElement>(`[data-col="${id}"]`)?.focus()
    }
    return
  }
  if (e.altKey) return
  if (e.key === ' ') {
    if (el?.closest('button, a, summary, [role=button]')) return
    e.preventDefault()
    if (!e.repeat) regenerate()
  } else if (key === 'l') s.update(current.id, { locked: !current.locked })
  else if (key === 'c') void copy(format.hex(current.hex), format.hex(current.hex))
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    removeColour(current.id)
  }
}
export function useShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])
}
