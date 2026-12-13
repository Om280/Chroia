import { useEffect, useMemo, useRef, useState } from 'react'
import type { Format } from '@/lib/color'
import { download, drawSheet, fileSlug, toCss, toTailwind3, toTailwind4, toTokens, toValues } from '@/lib/export'
import { useStudio } from '@/state/studio'
import { Dialog, Segmented } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { copy, toast } from '@/ui/toast'

const KINDS = [{ value: 'sheet', label: 'Colour sheet' }, { value: 'css', label: 'CSS' }, { value: 'tokens', label: 'Tokens' }, { value: 'tailwind', label: 'Tailwind' }, { value: 'values', label: 'Values' }] as const
const FORMATS = [{ value: 'hex', label: 'HEX' }, { value: 'rgb', label: 'RGB' }, { value: 'hsl', label: 'HSL' }, { value: 'oklch', label: 'OKLCH' }] as const

export const ExportDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => <Dialog open={open} onClose={onClose} title="Export palette" wide><Body /></Dialog>

function Body() {
  const { colors, title } = useStudio()
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('sheet')
  const [version, setVersion] = useState<'4' | '3'>('4')
  const [as, setAs] = useState<Format>('hex')
  const canvas = useRef<HTMLCanvasElement>(null)
  const name = title.trim() || 'Untitled palette'
  const slug = fileSlug(name)
  const file = useMemo(() => {
    if (kind === 'css') return { text: toCss(colors, name), name: `${slug}.css`, what: 'the CSS variables' }
    if (kind === 'tokens') return { text: toTokens(colors, name), name: `${slug}.tokens.json`, what: 'the design tokens' }
    if (kind === 'tailwind') return version === '4' ? { text: toTailwind4(colors, name), name: `${slug}.css`, what: 'the Tailwind theme' } : { text: toTailwind3(colors, name), name: 'tailwind.config.js', what: 'the Tailwind config' }
    if (kind === 'values') return { text: toValues(colors, as), name: `${slug}-${as}.txt`, what: 'the values' }
    return null
  }, [kind, version, as, colors, name, slug])

  useEffect(() => {
    if (kind === 'sheet') drawSheet(canvas.current!, colors, name).catch(() => toast('The sheet could not be drawn in this browser. The other formats still work.', { tone: 'error' }))
  }, [kind, colors, name])

  const png = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/png'))
  const copySheet = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
      toast('Copied the colour sheet')
    } catch {
      toast('This browser can’t copy pictures. Download the sheet instead.', { tone: 'error' })
    }
  }
  const save = async () => {
    try {
      download(file ? file.text : await png(), file ? file.name : `${slug}.png`)
    } catch {
      toast('The sheet could not be saved. Try again.', { tone: 'error' })
    }
  }
  return (
    <div>
      <div className="scroll-thin -mx-1 flex flex-wrap items-center gap-3 px-1">
        <div className="scroll-thin max-w-full overflow-x-auto"><Segmented label="Format" value={kind} options={KINDS} onChange={setKind} /></div>
        {kind === 'tailwind' && <Segmented label="Tailwind version" value={version} onChange={setVersion} options={[{ value: '4', label: 'v4' }, { value: '3', label: 'v3' }]} />}
        {kind === 'values' && <Segmented label="Value format" value={as} onChange={setAs} options={FORMATS} />}
      </div>
      <div className="mt-5 h-[min(540px,52dvh)] bg-sunken">
        {file
          ? <pre tabIndex={0} aria-label="Preview" className="value scroll-thin h-full overflow-auto p-5 text-[12px] leading-[1.8] select-text">{file.text}</pre>
          : <div className="flex h-full items-center justify-center p-4 sm:p-6"><canvas ref={canvas} role="img" aria-label={`Colour sheet for ${name}`} className="max-h-full max-w-full shadow-[0_1px_0_var(--line),0_0_0_1px_var(--line)]" /></div>}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <span className="value mr-auto text-ink-2">{file ? file.name : `${slug}.png, 2400 px wide`}</span>
        <button className="btn" onClick={() => (file ? copy(file.text, file.what) : copySheet())}><Icon name="copy" />Copy</button>
        <button className="btn btn-solid" onClick={save}><Icon name="export" />Download</button>
      </div>
    </div>
  )
}
