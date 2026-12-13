import table from '../../../shared/color-names.json'
import { deltaE, hexToCielab, hexToOklab } from './color'

/* The backend's vocabulary and ranking, so an edited colour keeps the name the engine would give it. */
const TABLE = Object.entries(table.names).map(([name, hex]) => ({ name, lab: hexToOklab(hex), cie: hexToCielab(hex) }))

const cache = new Map<string, string[]>()
function ranked(hex: string) {
  let r = cache.get(hex)
  if (!r) {
    const p = hexToOklab(hex)
    const cie = hexToCielab(hex)
    r = TABLE.map((t) => ({ ...t, d: (p[0] - t.lab[0]) ** 2 + (p[1] - t.lab[1]) ** 2 + (p[2] - t.lab[2]) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 60)
      .map((t) => ({ name: t.name, d: deltaE(cie, t.cie) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 14)
      .map((t) => t.name)
    if (cache.size > 600) cache.clear()
    cache.set(hex, r)
  }
  return r
}
export const nameColor = (hex: string) => ranked(hex)[0]!
/** Names for a whole palette, without repeats. Custom names win. */
export function namePalette(colors: { hex: string; name?: string | null }[]): string[] {
  const used = new Set(colors.flatMap((c) => (c.name ? [c.name] : [])))
  return colors.map((c) => {
    if (c.name) return c.name
    const pick = ranked(c.hex).find((r) => !used.has(r)) ?? ranked(c.hex)[0]!
    used.add(pick)
    return pick
  })
}
