import { animate, MotionConfig } from 'framer-motion'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { spring } from '@/lib/motion'
import { useStudio } from '@/state/studio'
import { resolveRoles, useRoleStore, type Roles, type TemplateName } from './roles'
import { DashboardPreview } from './templates/Dashboard'
import { MobilePreview } from './templates/Mobile'
import { PosterPreview } from './templates/Poster'
import { WebsitePreview } from './templates/Website'
import { filterValues, type Deficiency } from './vision'
import { quiet } from './wave'

export const TEMPLATES: Record<TemplateName, { label: string; View: ComponentType<{ roles: Roles }> }> = {
  website: { label: 'Website', View: WebsitePreview },
  mobile: { label: 'Mobile app', View: MobilePreview },
  dashboard: { label: 'Dashboard', View: DashboardPreview },
  poster: { label: 'Print', View: PosterPreview },
}

export function useRoles() {
  const colors = useStudio((s) => s.colors)
  const ground = useRoleStore((s) => s.ground)
  const picks = useRoleStore((s) => s.picks)
  const eased = useRoleStore((s) => s.eased)
  return useMemo(() => resolveRoles(colors, { ground, picks, eased }), [colors, ground, picks, eased])
}

/** A template laid out at a full desktop width and shrunk to fit, for comparing several at once. Not interactive, and drawn
    already settled. `after` holds the work back by that many milliseconds, so several at once do not arrive in one long frame. */
export function Scaled({ template, roles, width = 1280, after = 0 }: { template: TemplateName; roles: Roles; width?: number; after?: number }) {
  const [ready, setReady] = useState(!after)
  useEffect(() => {
    if (ready) return
    const t = setTimeout(() => setReady(true), after)
    return () => clearTimeout(t)
  }, [ready, after])
  const ref = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0.4)
  useLayoutEffect(() => {
    const el = ref.current!
    const fit = () => el.clientWidth && setZoom(el.clientWidth / width)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(fit)
    o.observe(el)
    return () => o.disconnect()
  }, [width])
  const { View } = TEMPLATES[template]
  return <div ref={ref} inert className="h-full overflow-hidden" style={{ background: roles.bg }}><div style={{ zoom, width, height: `${100 / zoom}%` }}>{ready && <MotionConfig skipAnimations><View roles={roles} /></MotionConfig>}</div></div>
}

/** Changing the kind or the severity slides from one matrix to the next, so every colour travels to its new place. */
export function VisionFilter({ id, kind, severity = 1 }: { id: string; kind: Deficiency | 'normal'; severity?: number }) {
  const ref = useRef<SVGFEColorMatrixElement>(null)
  const goal = kind === 'normal' ? filterValues('protanopia', 0) : filterValues(kind, severity)
  const shown = useRef(goal)
  useLayoutEffect(() => {
    const [from, to] = [shown.current, goal].map((s) => s.trim().split(/[\s,]+/).map(Number)) as [number[], number[]]
    const put = (t: number) => { shown.current = from.map((v, i) => +(v + (to[i]! - v) * t).toFixed(5)).join(' '); ref.current?.setAttribute('values', shown.current) }
    if (shown.current === goal || quiet() || 'live' in document.documentElement.dataset) return put(1)
    put(0)
    const run = animate(0, 1, { ...spring.glide, onUpdate: put })
    return () => run.stop()
  }, [goal])
  return <svg width="0" height="0" className="absolute" aria-hidden><filter id={id} colorInterpolationFilters="linearRGB"><feColorMatrix ref={ref} type="matrix" /></filter></svg>
}
