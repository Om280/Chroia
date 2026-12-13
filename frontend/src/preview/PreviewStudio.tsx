import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { contrast } from '@/lib/color'
import { cascade, curve, spring } from '@/lib/motion'
import { namePalette } from '@/lib/names'
import { useStudio } from '@/state/studio'
import { Segmented, Strip } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { AA, isDark, resolveRoles, ROLE_LABELS, TEXT_PAIRS, useRoleStore, type Arrangement, type Ground, type Role, type Roles, type TemplateName } from './roles'
import { Scaled, TEMPLATES, useRoles, VisionFilter } from './Scaled'
import { DEFICIENCIES, type Deficiency } from './vision'

const EDITABLE: Role[] = ['bg', 'surface', 'text', 'muted', 'primary', 'onPrimary', 'accent', 'onAccent', 'border']

function RoleRow({ role, roles, open, onOpen }: { role: Role; roles: Roles; open: boolean; onOpen: (r: Role | null) => void }) {
  const id = useId()
  const colors = useStudio((s) => s.colors)
  const names = useMemo(() => namePalette(colors), [colors])
  const { picks, pick, eased } = useRoleStore()
  const picked = colors.findIndex((c) => c.id === picks[role])
  const at = picked >= 0 ? picked : colors.findIndex((c) => c.hex === roles[role])
  const source = picked >= 0 ? (eased.includes(role) && colors[picked]!.hex !== roles[role] ? 'Yours, eased' : 'Yours') : at >= 0 ? 'Automatic' : 'Adjusted'
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => onOpen(open ? null : role)} className="flex min-h-11 w-full items-center gap-3 px-5 text-left hover:bg-sunken">
        <span className="tint h-7 w-7 shrink-0 shadow-[inset_0_0_0_1px_rgb(128_128_128/.35)]" style={{ background: roles[role] }} />
        <span className="flex-1 font-[540]">{ROLE_LABELS[role]}</span>
        <span className="truncate text-[13px] text-ink-2">{open ? source : at >= 0 ? names[at] : source}</span>
        <Icon name="down" size={14} className={`text-ink-3 transition-transform duration-[420ms] ease-(--spring-glide) ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={id} className="px-5 pb-4 pt-1" onKeyDown={(e) => e.key === 'Escape' && onOpen(null)}>
          <div className="grid grid-cols-6" role="group" aria-label={`Colour for ${ROLE_LABELS[role].toLowerCase()}`}>
            {colors.map((c, i) => (
              <motion.button key={c.id} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring.snap, delay: cascade(i, colors.length, 0.1) }} type="button" aria-pressed={picked === i} aria-label={`${names[i]}, ${c.hex.toUpperCase()}`} title={names[i]} onClick={() => pick(role, c.id)} className="tint relative grid aspect-square place-items-center focus-visible:z-10" style={{ background: c.hex }}>
                {i === at && <span className="grid h-5 w-5 place-items-center rounded-full bg-surface text-ink">{picked >= 0 ? <Icon name="check" size={13} /> : <span className="text-[11px] font-[650]">A</span>}</span>}
              </motion.button>
            ))}
          </div>
          {picked >= 0 && <button type="button" className="btn btn-quiet mt-2 -ml-3.5" onClick={() => pick(role, null)}>Choose automatically</button>}
        </div>
      )}
    </li>
  )
}

function Contrasts({ roles }: { roles: Roles }) {
  const ease = useRoleStore((s) => s.ease)
  return (
    <ul>
      {TEXT_PAIRS.map((p) => {
        const ratio = contrast(roles[p.fg], roles[p.bg])
        const ok = ratio >= AA
        return (
          <li key={p.key} className="flex min-h-[52px] items-center gap-3 border-t border-line px-5 py-2">
            <span className="tint grid h-8 w-11 shrink-0 place-items-center text-[15px] font-[600] shadow-[inset_0_0_0_1px_rgb(128_128_128/.35)]" style={{ background: roles[p.bg], color: roles[p.fg] }} aria-hidden>Ag</span>
            <span className="min-w-0 flex-1 leading-tight"><span className="block">{p.label}</span><span className={`flex items-center gap-1 text-[13px] ${ok ? 'text-ink-2' : 'font-[600]'}`}><Icon name={ok ? 'check' : 'close'} size={12} />{ok ? (ratio >= 7 ? 'Easy to read' : 'Readable') : 'Hard to read'}</span></span>
            <span className="value">{ratio.toFixed(1)}:1</span>
            {!ok && <button type="button" className="btn !h-8 !px-3" onClick={() => ease(p.fix)} aria-label={`Fix ${p.label.toLowerCase()}`}>Fix</button>}
          </li>
        )
      })}
    </ul>
  )
}

interface Option { key: string; title: string; roles: Roles; colors: { hex: string; weight?: number }[]; adopt: () => void }
function useOptions(current: Roles): Option[] {
  const colors = useStudio((s) => s.colors)
  const source = useStudio((s) => s.source)
  const takeId = useStudio((s) => s.takeId)
  const load = useStudio((s) => s.load)
  const { ground, picks, eased, adopt } = useRoleStore()
  return useMemo(() => {
    const now = { ground, picks, eased }
    const takes = source?.takes.filter((t) => t.id !== takeId).slice(0, 3) ?? []
    if (takes.length)
      return takes.map((t) => ({
        key: t.id, title: t.title, colors: t.colors,
        // Same ids by position as the studio store will give them, so the tile shows exactly what you get.
        roles: resolveRoles(t.colors.map((c, i) => ({ ...c, id: colors[i]?.id ?? `new${i}` })), now),
        adopt: () => load(t.colors, { takeId: t.id }),
      }))
    const idOf = (hex: string) => colors.find((c) => c.hex === hex)?.id
    const variants: { title: string; next: Arrangement }[] = [
      { title: isDark(current.bg) ? 'On a light ground' : 'On a dark ground', next: { ...now, ground: isDark(current.bg) ? 'light' : 'dark', picks: { ...picks, bg: undefined, surface: undefined, text: undefined, muted: undefined } } },
      { title: 'Primary and accent swapped', next: { ...now, picks: { ...picks, primary: idOf(current.accent), accent: idOf(current.primary), onPrimary: undefined, onAccent: undefined } } },
      { title: 'Primary as the ground', next: { ...now, eased: [], picks: { bg: idOf(current.primary) } } },
    ]
    return variants.map(({ title, next }) => ({ key: title, title, colors, roles: resolveRoles(colors, next), adopt: () => adopt(next) }))
  }, [colors, source, takeId, load, ground, picks, eased, adopt, current])
}

/** Where a tile sits inside the stage: the camera pulls back from it into Compare, and dives into it on the way out. */
interface Tile { x: number; y: number; s: number }
interface Shot { d: number; tile: Tile | null; opening?: boolean }
const VIEWS = {
  from: ({ d, tile, opening }: Shot) => (tile
    ? opening ? { x: -tile.x / tile.s, y: -tile.y / tile.s, scale: 1 / tile.s, zIndex: 1 } : { x: tile.x, y: tile.y, scale: tile.s, zIndex: 3 }
    : { x: `${d * 100}%`, rotateY: d * 24, scale: 1, zIndex: 3 }),
  here: { x: 0, y: 0, scale: 1, rotateY: 0, zIndex: 2, opacity: 1, filter: 'brightness(1)' },
  gone: ({ d, tile, opening }: Shot) => (tile
    ? opening ? { x: tile.x, y: tile.y, scale: tile.s, zIndex: 3, opacity: 0, transition: { ...spring.glide, opacity: { duration: 0.16, ease: curve.launch, delay: 0.34 } } } : { x: -tile.x / tile.s, y: -tile.y / tile.s, scale: 1 / tile.s, zIndex: 1 }
    : { x: d > 0 ? '-22%' : '42%', y: '9%', scale: 0.82, rotateY: d * -16, zIndex: 1, filter: 'brightness(.45)' }),
}

/** The view on its way out stops its own ambient motion, so the whole frame goes to the move. */
function Slot({ children }: { children: ReactNode }) {
  return <div data-covered={useIsPresent() ? undefined : ''} className="h-full">{children}</div>
}

function Compare({ template, roles, onDone }: { template: TemplateName; roles: Roles; onDone: (tile: HTMLElement) => void }) {
  const title = useStudio((s) => s.title)
  const colors = useStudio((s) => s.colors)
  const options = useOptions(roles)
  return (
    <div className="scroll-thin grid h-full auto-rows-[minmax(300px,1fr)] gap-px overflow-y-auto bg-line @3xl:grid-cols-2">
      <div data-tile className="flex min-w-0 flex-col bg-surface">
        <div className="min-h-0 flex-1"><Scaled template={template} roles={roles} /></div>
        <Strip colors={colors} className="h-2.5" />
        <div className="flex h-12 items-center justify-between gap-3 px-4"><span className="truncate font-[560]">{title}</span><span className="text-ink-2">Showing now</span></div>
      </div>
      {options.map((o, i) => (
        <div key={o.key} className="group relative flex min-w-0 flex-col bg-surface">
          <div className="min-h-0 flex-1"><Scaled template={template} roles={o.roles} after={420 + i * 160} /></div>
          <Strip colors={o.colors} className="h-2.5" />
          <div className="flex h-12 items-center justify-between gap-3 px-4"><span className="truncate font-[560]">{o.title}</span><span className="flex shrink-0 items-center gap-2 text-ink-2 group-hover:text-ink">Use this one<Icon name="arrow" size={14} /></span></div>
          <button type="button" aria-label={`Use ${o.title}`} onClick={(e) => { o.adopt(); onDone(e.currentTarget.parentElement!) }} className="absolute inset-0 focus-visible:-outline-offset-4" />
        </div>
      ))}
    </div>
  )
}

export function PreviewStudio() {
  const filter = useId()
  const roles = useRoles()
  const { template, setTemplate, ground, setGround, picks, eased, reset } = useRoleStore()
  const [open, setOpen] = useState<Role | null>(null)
  const [compare, setCompare] = useState(false)
  const [shot, setShot] = useState<Shot>({ d: 1, tile: null })
  const stage = useRef<HTMLDivElement>(null)
  const order = Object.keys(TEMPLATES) as TemplateName[]
  const go = (to: TemplateName) => { setShot({ d: Math.sign(order.indexOf(to) - order.indexOf(template)) || 1, tile: null }); setTemplate(to) }
  const tileOf = (el: Element): Tile => {
    const [a, b] = [stage.current!.getBoundingClientRect(), el.getBoundingClientRect()]
    return { x: b.left - a.left, y: b.top - a.top, s: b.width / a.width }
  }
  const toggle = () => {
    const tile = compare ? tileOf(stage.current!.querySelector('[data-tile]')!) : { x: 0, y: 0, s: stage.current!.clientWidth >= 768 ? 0.5 : 0.82 }
    setShot({ d: 1, tile, opening: !compare })
    setCompare(!compare)
  }
  const [vision, setVision] = useState<Deficiency | 'normal'>('normal')
  // The filter stays on just long enough to travel back to normal.
  const [leaving, setLeaving] = useState(false)
  const look = (v: Deficiency | 'normal') => { setVision(v); setLeaving(v === 'normal'); if (v === 'normal') setTimeout(() => setLeaving(false), 900) }
  const { View } = TEMPLATES[template]
  const changed = ground !== 'auto' || eased.length > 0 || Object.values(picks).some(Boolean)
  const low = TEXT_PAIRS.filter((p) => contrast(roles[p.fg], roles[p.bg]) < AA).length

  return (
    <div className="@container h-full bg-bg">
      <div className="scroll-thin flex h-full flex-col overflow-y-auto @4xl:flex-row @4xl:overflow-hidden">
        <div className="flex min-h-0 min-w-0 shrink-0 flex-col @4xl:h-full @4xl:flex-1 @4xl:shrink">
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-[var(--gutter)] py-2.5">
            <Segmented label="Preview" value={template} onChange={go} className="max-w-full overflow-x-auto [scrollbar-width:none]" options={order.map((value) => ({ value, label: TEMPLATES[value].label }))} />
            <div className="flex flex-1 items-center justify-end gap-2">
              <select aria-label="Show the preview as seen with" value={vision} onChange={(e) => look(e.target.value as Deficiency | 'normal')} className="field !w-auto min-w-0 flex-1 pr-7 @2xl:flex-none">
                <option value="normal">Normal vision</option>
                {DEFICIENCIES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button type="button" className={`btn ${compare ? 'btn-solid' : ''}`} aria-pressed={compare} onClick={toggle}>Compare</button>
            </div>
          </div>
          <VisionFilter id={filter} kind={vision} />
          <div ref={stage} className="relative h-[72dvh] min-h-[420px] overflow-hidden bg-sunken [perspective:1800px] @4xl:h-auto @4xl:min-h-0 @4xl:flex-1" style={vision === 'normal' && !leaving ? undefined : { filter: `url(#${filter})` }}>
            <AnimatePresence initial={false} custom={shot}>
              <motion.div key={compare ? 'compare' : template} custom={shot} variants={VIEWS} initial="from" animate="here" exit="gone" transition={spring.glide} className="absolute inset-0 origin-top-left bg-bg will-change-transform"><Slot>
                {compare ? <Compare template={template} roles={roles} onDone={(el) => { setShot({ d: 1, tile: tileOf(el) }); setCompare(false) }} /> : <div className="scroll-thin h-full overflow-y-auto overflow-x-hidden"><View roles={roles} /></div>}
              </Slot></motion.div>
            </AnimatePresence>
          </div>
        </div>

        <aside aria-label="Assign colours" className="scroll-thin shrink-0 border-t border-line bg-surface @4xl:h-full @4xl:w-[308px] @4xl:overflow-y-auto @4xl:border-l @4xl:border-t-0">
          <div className="flex h-14 items-center justify-between pl-5 pr-2.5">
            <h2 className="title text-[18px]">Assign colours</h2>
            <button type="button" className="btn btn-quiet" disabled={!changed} onClick={reset}>Reset</button>
          </div>
          <div className="px-5 pb-4">
            <Segmented<Ground> label="Ground" value={ground} onChange={setGround} options={[{ value: 'auto', label: 'Auto' }, { value: 'light', label: <><Icon name="sun" size={14} />Light</> }, { value: 'dark', label: <><Icon name="moon" size={14} />Dark</> }]} />
          </div>
          <ul className="border-t border-line">{EDITABLE.map((r) => <RoleRow key={r} role={r} roles={roles} open={open === r} onOpen={setOpen} />)}</ul>
          <div className="flex items-baseline justify-between border-t border-line px-5 pb-3 pt-6"><h3 className="title text-[18px]">Text contrast</h3><span className="text-[13px] text-ink-2" role="status">{low ? `${low} to fix` : 'All readable'}</span></div>
          <Contrasts roles={roles} />
        </aside>
      </div>
    </div>
  )
}
