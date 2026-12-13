import { format, hexToRgb, readableOn, type Format } from './color'
import { namePalette } from './names'
import type { Color } from './types'

export interface Entry { name: string; slug: string; hex: string; weight: number }

const slugify = (text: string) => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
export const fileSlug = (title: string) => slugify(title) || 'palette'

/** Names and slugs for every colour. Slugs are safe in CSS, JSON and file names, and never repeat. */
export function entries(colors: Color[]): Entry[] {
  const names = namePalette(colors)
  const used = new Set<string>()
  return colors.map((c, i) => {
    const base = slugify(names[i]!) || `colour-${i + 1}`
    let slug = base
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`
    used.add(slug)
    return { name: names[i]!, slug, hex: c.hex, weight: c.weight }
  })
}

// A title or name must not be able to close the comment it sits in.
const comment = (text: string) => text.replaceAll('*/', '* /').replace(/\s+/g, ' ')

export const toCss = (colors: Color[], title: string) =>
  `/* ${comment(title)} */\n:root {\n${entries(colors).map((e) => `  --color-${e.slug}: ${e.hex};`).join('\n')}\n}\n`

/** W3C Design Tokens (DTCG) 2025.10: colours are objects, with the hex as a fallback. */
export function toTokens(colors: Color[], title: string) {
  const group: Record<string, unknown> = { $type: 'color', $description: title }
  for (const e of entries(colors)) {
    group[e.slug] = {
      $value: { colorSpace: 'srgb', components: hexToRgb(e.hex).map((v) => +(v / 255).toFixed(4)), alpha: 1, hex: e.hex },
      $description: e.name,
    }
  }
  return `${JSON.stringify({ [fileSlug(title)]: group }, null, 2)}\n`
}

export const toTailwind4 = (colors: Color[], title: string) =>
  `/* ${comment(title)} */\n@import "tailwindcss";\n\n@theme {\n${entries(colors).map((e) => `  --color-${e.slug}: ${e.hex};`).join('\n')}\n}\n`

export const toTailwind3 = (colors: Color[], title: string) =>
  `/* ${comment(title)} */\n/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n${entries(colors).map((e) => `        '${e.slug}': '${e.hex}',`).join('\n')}\n      },\n    },\n  },\n}\n`

export const toValues = (colors: Color[], as: Format) => `${colors.map((c) => format[as](c.hex)).join('\n')}\n`

export function download(content: Blob | string, name: string) {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type: 'text/plain' }) : content)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const SHEET = { w: 2400, m: 96, band: 1000 }
const SANS = '"Mona Sans Variable", system-ui, sans-serif'
const MONO = '"Martian Mono Variable", ui-monospace, monospace'

/** Draws the colour sheet: the palette in its real proportions, then every colour with its four values. */
export async function drawSheet(canvas: HTMLCanvasElement, colors: Color[], title: string) {
  // Canvas doesn't wait for web fonts by itself.
  await Promise.all([document.fonts.load(`560 100px ${SANS}`), document.fonts.load(`400 26px ${MONO}`)])
  const list = entries(colors)
  const { w, m, band } = SHEET
  const cols = list.length <= 6 ? list.length : Math.ceil(list.length / 2)
  const rows = Math.ceil(list.length / cols)
  const gap = 48
  const cell = (w - m * 2 - gap * (cols - 1)) / cols
  const rowH = 372
  const head = band + 260
  canvas.width = w
  canvas.height = head + rows * rowH + 120
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f6f6f6'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const total = list.reduce((n, e) => n + e.weight, 0) || 1
  let x = 0
  list.forEach((e, i) => {
    const end = i === list.length - 1 ? w : x + (e.weight / total) * w
    ctx.fillStyle = e.hex
    // Whole pixels, so no hairline shows between colours.
    ctx.fillRect(Math.round(x), 0, Math.round(end) - Math.round(x), band)
    ctx.fillStyle = readableOn(e.hex)
    ctx.font = `500 24px ${MONO}`
    const share = `${Math.round((e.weight / total) * 100)}%`
    if (end - x > ctx.measureText(share).width + 40) ctx.fillText(share, x + 28, band - 34)
    x = end
  })

  const font = (weight: number, size: number, family: string, stretch: CanvasFontStretch = 'normal', spacing = 0) => {
    ctx.font = `${weight} ${size}px ${family}`
    ctx.fontStretch = stretch
    ctx.letterSpacing = `${size * spacing}px`
  }
  /** Shrinks until the text fits, then cuts it with an ellipsis. */
  const fit = (text: string, max: number, size: number, floor: number, set: (size: number) => void) => {
    set(size)
    while (size > floor && ctx.measureText(text).width > max) set(size -= 2)
    while (text.length > 1 && ctx.measureText(text).width > max) text = `${text.slice(0, -2).trimEnd()}…`
    return text
  }

  ctx.fillStyle = '#181818'
  const name = fit(title, w - m * 2 - 320, 116, 56, (s) => font(560, s, SANS, 'semi-expanded', -0.045))
  ctx.fillText(name, m - 6, band + 164)
  font(620, 34, SANS, 'semi-expanded', -0.03)
  ctx.textAlign = 'right'
  ctx.fillText('Chroia', w - m, band + 160)
  ctx.textAlign = 'left'

  list.forEach((e, i) => {
    const cx = m + (i % cols) * (cell + gap)
    const cy = head + Math.floor(i / cols) * rowH
    ctx.fillStyle = e.hex
    ctx.fillRect(cx, cy, cell, 72)
    ctx.fillStyle = '#181818'
    ctx.fillText(fit(e.name, cell, 36, 22, (s) => font(560, s, SANS, 'semi-expanded', -0.02)), cx, cy + 132)
    ctx.fillStyle = '#4c4c4c'
    ;(['hex', 'rgb', 'hsl', 'oklch'] as const).forEach((f, k) => {
      ctx.fillText(fit(format[f](e.hex), cell, 22, 12, (s) => font(400, s, MONO, 'normal', -0.02)), cx, cy + 184 + k * 38)
    })
  })
}
