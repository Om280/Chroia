import { create } from 'zustand'
import { api } from '@/lib/api'
import type { Source } from '@/lib/types'
import { toast, toastError } from '@/ui/toast'
import { shrink } from '@/lib/shrink'
import { useStudio } from './studio'

/* The single door for turning anything into a palette: every entry point in the app goes through it. */
interface Ingest { stage: 'idle' | 'reading' | 'composing'; preview: string | null; source: Source | null }
export const useIngest = create<Ingest>(() => ({ stage: 'idle', preview: null, source: null }))

const MAX = 25 * 1024 * 1024
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff'

function reset() {
  const { preview } = useIngest.getState()
  if (preview) URL.revokeObjectURL(preview)
  useIngest.setState({ stage: 'idle', preview: null, source: null })
}
/** Called by the transition scene when the picture has become its palette. */
export const finishIngest = reset

export async function ingestImage(file: File | undefined | null, go: (path: string) => void) {
  if (!file || useIngest.getState().stage !== 'idle') return
  if (!file.type.startsWith('image/')) return toast('That isn’t an image. CHROIA reads JPEG, PNG, WebP, GIF, BMP and TIFF.', { tone: 'error' })
  if (file.size > MAX) return toast(`That image is ${(file.size / 1048576).toFixed(0)} MB. The limit is 25 MB.`, { tone: 'error' })
  useIngest.setState({ stage: 'reading', preview: URL.createObjectURL(file), source: null })
  try {
    const source = await api.image(await shrink(file))
    useStudio.getState().openSource(source)
    useIngest.setState({ stage: 'composing', source })
    go('/studio')
  } catch (e) {
    reset()
    toastError(e)
  }
}
export const useOpenSource = () => useStudio((s) => s.openSource)
