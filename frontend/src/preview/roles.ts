import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clamp, contrast, hexToOklab, hexToOklch, mixOklab, oklabDistance, oklchToHex, simulate } from '@/lib/color'

export interface Roles {
  bg: string; surface: string; text: string; muted: string
  primary: string; onPrimary: string; accent: string; onAccent: string; border: string
  /** Four to eight chart colours, mutually distinct and visible on `surface`. */
  series: string[]
  /** Every palette colour, dark to light, for illustration. */
  all: string[]
}
export type Role = 'bg' | 'surface' | 'text' | 'muted' | 'primary' | 'onPrimary' | 'accent' | 'onAccent' | 'border'
export type Ground = 'auto' | 'light' | 'dark'
type Input = { hex: string; weight?: number }

export const ROLE_LABELS: Record<Role, string> = {
  bg: 'Background', surface: 'Surface', text: 'Text', muted: 'Quiet text', primary: 'Primary', onPrimary: 'Text on primary', accent: 'Accent', onAccent: 'Text on accent', border: 'Lines',
}
export const AA = 4.5
/** Hex rounding can lose a few hundredths, so aim slightly above. */
const AIM = 4.6

const worst = (hex: string, grounds: string[]) => Math.min(...grounds.map((g) => contrast(hex, g)))

/** The colour itself when it reads on every ground, otherwise the same hue at the nearest lightness that does. */
export function legible(hex: string, grounds: string[], target = AIM): string {
  if (worst(hex, grounds) >= Math.min(target, AA)) return hex
  const [L, c, h] = hexToOklch(hex)
  const options = [0, 1].flatMap((end) => {
    if (worst(end ? '#ffffff' : '#000000', grounds) < target) return []
    let near = L
    let far = end
    for (let i = 0; i < 14; i++) {
      const mid = (near + far) / 2
      if (worst(oklchToHex(mid, c, h), grounds) >= target) far = mid
      else near = mid
    }
    return [{ hex: oklchToHex(far, c, h), move: Math.abs(far - L) }]
  })
  if (options.length) return options.sort((a, b) => a.move - b.move)[0]!.hex
  return worst('#ffffff', grounds) >= worst('#000000', grounds) ? '#ffffff' : '#000000'
}

const best = <T,>(list: T[], score: (v: T) => number): T | undefined => {
  let top: T | undefined
  let high = -Infinity
  for (const v of list) {
    const s = score(v)
    if (s > high) [top, high] = [v, s]
  }
  return top
}
export const isDark = (hex: string) => contrast(hex, '#ffffff') >= contrast(hex, '#000000')

export interface AssignOptions {
  ground?: Ground
  /** Roles the user has set. Kept exactly as given, even when hard to read. */
  fixed?: Partial<Record<Role, string>>
  /** Fixed roles the user asked to have made legible. */
  eased?: Role[]
}

export function assignRoles(colors: Input[], { ground = 'auto', fixed = {}, eased = [] }: AssignOptions = {}): Roles {
  const list = (colors.length ? colors : [{ hex: '#808080' }]).map((c) => {
    const [l, c_, h] = hexToOklch(c.hex)
    return { hex: c.hex, l, c: c_, h, w: c.weight ?? 1 / colors.length }
  })
  const hexes = list.map((c) => c.hex)
  const set = (role: Role, auto: () => string, grounds: string[]) => {
    const f = fixed[role]
    if (!f) return auto()
    return eased.includes(role) ? legible(f, grounds) : f
  }

  // Ground: quiet colours only. A palette without one gets its own hue taken to paper or to night.
  const lights = list.filter((c) => c.l > 0.84 && c.c < 0.075)
  const darks = list.filter((c) => c.l < 0.32 && c.c < 0.11)
  const sum = (a: typeof list) => a.reduce((n, c) => n + c.w, 0)
  const dark = ground === 'auto' ? (lights.length ? sum(darks) > sum(lights) * 2.2 : darks.length > 0) : ground === 'dark'
  const makeBg = () => {
    const pick = dark ? best(darks, (c) => -c.l * 1.6 - c.c + c.w * 0.3) : best(lights, (c) => c.l * 1.6 - c.c * 2 + c.w * 0.3)
    if (pick) return pick.hex
    const seed = best(list, (c) => (dark ? -c.l : c.l) + c.w * 0.4)!
    return dark ? oklchToHex(0.17, Math.min(seed.c * 0.3, 0.035), seed.h) : oklchToHex(0.965, Math.min(seed.c * 0.25, 0.018), seed.h)
  }
  const bg = fixed.bg ?? makeBg()
  const [bl, bc, bh] = hexToOklch(bg)
  const night = isDark(bg)
  const extreme = night ? '#ffffff' : '#000000'

  const surface = set('surface', () => {
    const near = best(
      list.filter((c) => c.hex !== bg && Math.abs(c.l - bl) < 0.1 && c.c < 0.03 && contrast(c.hex, extreme) > 8 && oklabDistance(c.hex, bg) > 0.018),
      (c) => -oklabDistance(c.hex, bg),
    )
    if (near) return near.hex
    // Raised grounds get lighter, unless that would squeeze the text.
    const step = night ? (bl < 0.32 ? 0.045 : -0.05) : bl > 0.955 ? -0.032 : bl > 0.7 ? Math.min(0.03, 0.99 - bl) : 0.05
    return oklchToHex(clamp(bl + step), bc, bh)
  }, [fixed.text ?? extreme])

  // Text must work on both grounds; if a chosen surface makes that impossible, the background wins.
  const both = [bg, surface].some((g) => contrast(extreme, g) < AIM) ? [bg] : [bg, surface]
  const text = set('text', () => {
    // Long text in a vivid colour is tiring, so only very small palettes set it that way.
    const ok = list.filter((c) => worst(c.hex, both) >= AA && (c.c < 0.11 || list.length < 4))
    const pick = best(ok, (c) => Math.min(worst(c.hex, both), 12) / 12 - c.c * 0.9)
    if (pick) return pick.hex
    const seed = best(list, (c) => Math.abs(c.l - bl) - c.c * 0.5)!
    return legible(oklchToHex(night ? 0.95 : 0.24, Math.min(seed.c, night ? 0.02 : 0.05), seed.h), both)
  }, both)
  const muted = set('muted', () => {
    const lead = worst(text, both)
    const ok = list.filter((c) => c.hex !== text && c.c < 0.07 && worst(c.hex, both) >= AA && worst(c.hex, both) < lead * 0.72)
    return best(ok, (c) => -c.c)?.hex ?? legible(mixOklab(text, bg, 0.34), both)
  }, both)

  const vivid = (c: (typeof list)[number]) =>
    (Math.min(c.c, 0.2) / 0.2) * 1 + (Math.min(contrast(c.hex, bg), 3) / 3) * 0.9 + c.w * 0.5 - (c.hex === text ? 0.35 : 0)
  const usable = list.filter((c) => oklabDistance(c.hex, bg) > 0.12)
  const primary = fixed.primary ?? best(usable, vivid)?.hex ?? text
  const accent =
    fixed.accent ??
    best(
      usable.filter((c) => oklabDistance(c.hex, primary) > 0.09),
      (c) => vivid(c) + Math.min(oklabDistance(c.hex, primary), 0.35) * 2.2,
    )?.hex ??
    ((): string => {
      const [l, c, h] = hexToOklch(primary)
      return oklchToHex(clamp(l > 0.55 ? l - 0.2 : l + 0.22, 0.12, 0.94), c, h)
    })()
  const onto = (role: Role, ground: string) =>
    set(role, () => {
      const ok = [...hexes, text, bg].filter((h) => contrast(h, ground) >= AA)
      return best(ok, (h) => Math.min(contrast(h, ground), 9) / 9 - hexToOklch(h)[1] * 1.2) ?? legible(contrast(bg, ground) > contrast(text, ground) ? bg : text, [ground])
    }, [ground])

  return {
    bg, surface, text, muted, primary, accent,
    onPrimary: onto('onPrimary', primary),
    onAccent: onto('onAccent', accent),
    border: fixed.border ?? mixOklab(bg, text, night ? 0.2 : 0.16),
    series: makeSeries([primary, accent, ...[...list].sort((a, b) => vivid(b) - vivid(a)).map((c) => c.hex)], surface),
    all: [...list].sort((a, b) => a.l - b.l).map((c) => c.hex),
  }
}

/** Least distance between two chart colours, with normal vision and with red-green deficiency. */
export const SERIES_FLOOR = 0.085
const seen = new Map<string, number[][]>()
function views(hex: string) {
  let v = seen.get(hex)
  if (!v) {
    if (seen.size > 2000) seen.clear()
    seen.set(hex, (v = (['normal', 'protanopia', 'deuteranopia'] as const).map((k) => hexToOklab(simulate(hex, k)))))
  }
  return v
}
export const seriesGap = (a: string, b: string) => {
  const y = views(b)
  return Math.min(...views(a).map((p, i) => Math.hypot(p[0]! - y[i]![0]!, p[1]! - y[i]![1]!, p[2]! - y[i]![2]!) * (i ? 1.4 : 1)))
}

function makeSeries(candidates: string[], surface: string, least = isDark(surface) ? 3 : 2.2): string[] {
  const visible = [...new Set(candidates)].map((h) => legible(h, [surface], least))
  const out: string[] = []
  const gap = (h: string) => Math.min(1, ...out.map((o) => seriesGap(h, o)))
  for (const h of visible) if (out.length < 8 && gap(h) >= SERIES_FLOOR) out.push(h)
  if (out.length >= 4) return out
  // Too few distinct hues in the palette: add lightness steps of the ones it has, staying near the originals.
  const last = least <= 2
  const steps = visible.slice(0, 5).flatMap((hex) => {
    const [l, c, h] = hexToOklch(hex)
    const [from, to] = last ? [0.02, 0.99] : [0.3, 0.88]
    return Array.from({ length: 20 }, (_, i) => from + ((to - from) * i) / 19)
      .map((L) => ({ hex: oklchToHex(L, c, h), move: last ? 0 : Math.abs(L - l) }))
      .filter((x) => contrast(x.hex, surface) >= least)
  })
  while (out.length < 4) {
    const next = best(steps, (x) => Math.min(gap(x.hex), last ? 1 : 0.15) - x.move * 0.2 - (gap(x.hex) < SERIES_FLOOR ? 1 : 0))
    if (!next || gap(next.hex) < (last ? 0.02 : SERIES_FLOOR)) break
    out.push(next.hex)
  }
  // Little room on this surface: accept fainter marks rather than ones that look alike.
  return out.length < 4 && !last ? makeSeries(candidates, surface, 2) : out
}
export interface Pair { key: string; label: string; fg: Role; bg: Role; fix: Role }
export const TEXT_PAIRS: Pair[] = [
  { key: 'text-bg', label: 'Text on background', fg: 'text', bg: 'bg', fix: 'text' },
  { key: 'text-surface', label: 'Text on surface', fg: 'text', bg: 'surface', fix: 'surface' },
  { key: 'muted-bg', label: 'Quiet text', fg: 'muted', bg: 'bg', fix: 'muted' },
  { key: 'on-primary', label: 'Text on primary', fg: 'onPrimary', bg: 'primary', fix: 'onPrimary' },
  { key: 'on-accent', label: 'Text on accent', fg: 'onAccent', bg: 'accent', fix: 'onAccent' },
]

export type TemplateName = 'website' | 'mobile' | 'dashboard' | 'poster'
interface RoleState {
  template: TemplateName
  setTemplate: (template: TemplateName) => void
  ground: Ground
  /** Role to palette colour id. An id that has left the palette falls back to the automatic choice. */
  picks: Partial<Record<Role, string>>
  eased: Role[]
  setGround: (ground: Ground) => void
  pick: (role: Role, id: string | null) => void
  ease: (role: Role) => void
  /** Take over a whole arrangement at once. */
  adopt: (next: Partial<Pick<RoleState, 'ground' | 'picks' | 'eased'>>) => void
  reset: () => void
}
export const useRoleStore = create<RoleState>()(
  persist(
    (set) => ({
      template: 'website', ground: 'auto', picks: {}, eased: [],
      setTemplate: (template) => set({ template }),
      // A chosen background would make the light/dark choice do nothing, so the flip clears it.
      setGround: (ground) => set((s) => ({ ground, picks: { ...s.picks, bg: undefined, surface: undefined } })),
      pick: (role, id) => set((s) => ({ picks: { ...s.picks, [role]: id ?? undefined }, eased: s.eased.filter((r) => r !== role) })),
      ease: (role) => set((s) => ({ eased: [...s.eased.filter((r) => r !== role), role] })),
      adopt: (next) => set({ eased: [], ...next }),
      reset: () => set({ ground: 'auto', picks: {}, eased: [] }),
    }),
    { name: 'chroia.roles', version: 1 },
  ),
)

export type Arrangement = Pick<RoleState, 'ground' | 'picks' | 'eased'>
export function resolveRoles(colors: (Input & { id: string })[], { ground, picks, eased }: Arrangement): Roles {
  const fixed: Partial<Record<Role, string>> = {}
  for (const [role, id] of Object.entries(picks)) {
    const hex = colors.find((c) => c.id === id)?.hex
    if (hex) fixed[role as Role] = hex
  }
  return assignRoles(colors, { ground, fixed, eased })
}
