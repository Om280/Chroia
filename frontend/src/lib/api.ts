import type { Board, Collection, Color, Comparison, Page, Pin, PinterestStatus, Report, SavedPalette, Scheme, Session, Side, Source, Take, VibePreset } from './types'

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public detail?: unknown) { super(message) }
}

let session: Promise<Session> | null = null
/** One session per page load; `refresh` re-reads it (after connecting Pinterest, or when the cookie was replaced). */
export function getSession(refresh = false): Promise<Session> {
  if (!session || refresh) {
    session = send<Session>('GET', '/session')
    session.catch(() => { session = null })
  }
  return session
}

async function send<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, retried = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (method !== 'GET') headers['X-CSRF-Token'] = (await getSession()).csrf_token
  const form = body instanceof FormData
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(`/api${path}`, { method, headers, signal, credentials: 'same-origin', body: body === undefined ? undefined : form ? body : JSON.stringify(body) })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError('offline', 'CHROIA can’t be reached. Check your connection, then try again.', 0)
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (res.ok) return data as T
  const err = data?.error ?? (res.status === 413 ? { code: 'file_too_large', message: 'That image is too large to upload. Save it as a JPEG and try again.' } : undefined)
  if (err?.code === 'csrf_failed' && !retried) {
    await getSession(true)
    return send(method, path, body, signal, true)
  }
  throw new ApiError(err?.code ?? 'offline', err?.message ?? 'CHROIA didn’t answer. Wait a moment, then try again.', res.status, err?.detail)
}

const q = (params: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v == null || v === '' ? [] : [[k, String(v)]])))
  return s.size ? `?${s}` : ''
}

export const api = {
  image(file: File, opts: { count?: number; fidelity?: number } = {}) {
    const f = new FormData()
    f.set('file', file)
    for (const [k, v] of Object.entries(opts)) f.set(k, String(v))
    return send<Source>('POST', '/sources/image', f)
  },
  presets: () => send<VibePreset[]>('GET', '/vibe/presets'),
  /** A fresh sentence combining a scene, feelings, light and an accent. Every phrase is one the engine understands. */
  surprise: () => send<{ text: string }>('GET', '/vibe/surprise'),
  vibe: (body: { text: string; count?: number; use_llm?: boolean; preview?: boolean }) => send<Source>('POST', '/sources/vibe', body),
  pinterestSource: (body: { pin_ids?: string[]; board_id?: string; count?: number; fidelity?: number }) => send<Source>('POST', '/sources/pinterest', body),
  compose: (id: string, body: { count: number; fidelity: number; seed: number; interpretation?: string; locked: { index: number; hex: string }[] }, signal?: AbortSignal) =>
    send<{ takes: Take[] }>('POST', `/sources/${id}/compose`, body, signal),
  history: (before?: string | null) => send<{ items: Source[]; next: string | null }>('GET', `/sources${q({ limit: 24, before })}`),
  source: (id: string) => send<Source>('GET', `/sources/${id}`),
  deleteSource: (id: string) => send<void>('DELETE', `/sources/${id}`),

  regenerate: (body: { colors: Color[]; seed: number; source_id?: string }) => send<{ colors: Color[] }>('POST', '/color/regenerate', body),
  harmony: (body: { base: string; scheme: Scheme; count: number; seed?: number }) => send<{ colors: string[] }>('POST', '/color/harmony', body),
  variations: (colors: Color[], signal?: AbortSignal) => send<{ takes: Take[] }>('POST', '/color/variations', { colors }, signal),
  report: (colors: Color[], signal?: AbortSignal) => send<Report>('POST', '/color/report', { colors }, signal),
  compare: (a: Side, b: Side) => send<Comparison>('POST', '/color/compare', { a, b }),

  palettes: (p: { collection_id?: string; q?: string } = {}) => send<SavedPalette[]>('GET', `/palettes${q(p)}`),
  savePalette: (body: { name: string; colors: Color[]; source_id?: string | null; collection_id?: string | null; note?: string }) => send<SavedPalette>('POST', '/palettes', body),
  updatePalette: (id: string, body: Partial<Pick<SavedPalette, 'name' | 'colors' | 'collection_id' | 'note'>>) => send<SavedPalette>('PATCH', `/palettes/${id}`, body),
  deletePalette: (id: string) => send<void>('DELETE', `/palettes/${id}`),
  collections: () => send<Collection[]>('GET', '/collections'),
  createCollection: (name: string) => send<Collection>('POST', '/collections', { name }),
  renameCollection: (id: string, name: string) => send<Collection>('PATCH', `/collections/${id}`, { name }),
  deleteCollection: (id: string) => send<void>('DELETE', `/collections/${id}`),
  savePreferences: (p: Record<string, unknown>) => send<Record<string, unknown>>('PUT', '/preferences', p),

  pinterest: {
    connectUrl: '/api/pinterest/connect',
    status: () => send<PinterestStatus>('GET', '/pinterest/status'),
    disconnect: () => send<PinterestStatus>('POST', '/pinterest/disconnect'),
    /** Checks the app keys with Pinterest, then keeps them encrypted on the server. They are never sent back. */
    setup: (client_id: string, client_secret: string) => send<PinterestStatus>('POST', '/pinterest/setup', { client_id, client_secret }),
    forgetSetup: () => send<PinterestStatus>('DELETE', '/pinterest/setup'),
    boards: (p: { bookmark?: string | null; q?: string } = {}) => send<Page<Board>>('GET', `/pinterest/boards${q(p)}`),
    pins: (boardId: string, bookmark?: string | null) => send<Page<Pin>>('GET', `/pinterest/boards/${encodeURIComponent(boardId)}/pins${q({ bookmark })}`),
    searchPins: (text: string, bookmark?: string | null) => send<Page<Pin>>('GET', `/pinterest/pins/search${q({ q: text, bookmark })}`),
  },
}
