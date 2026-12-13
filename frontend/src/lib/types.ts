/* Mirror of docs/CONTRACTS.md */
export interface Color { hex: string; name?: string | null; weight: number; locked: boolean }
export interface Take { id: string; title: string; interpretation: string; rationale: string; colors: Color[] }
export interface Cluster { hex: string; l: number; c: number; h: number; weight: number; salience: number; image_share: number; x: number; y: number; image_index: number }
export interface VibeBrief {
  hues: { center: number; width: number; weight: number; label: string }[]
  saturation: [number, number]
  brightness: [number, number]
  temperature: number
  moods: string[]
  harmony: string
  contrast: 'soft' | 'medium' | 'strong'
  matched: { term: string; effect: string }[]
  engine: 'lexicon' | 'llm'
  confidence: number
}
export interface Analysis {
  clusters: Cluster[]
  families: { name: string; weight: number }[]
  images: { ok: boolean; error: string | null; width: number; height: number; fit: number }[]
  lightness: number; chroma: number; contrast: number; temperature: number; cohesion: number
}
export interface Source {
  id: string; kind: 'image' | 'vibe' | 'pinterest'; title: string; created_at: string; thumb_url: string | null
  takes: Take[]; fidelity: number; count: number
  analysis: Analysis | null
  brief: VibeBrief | null
  pinterest: null | { board_id: string | null; pin_ids: string[]; sample: boolean; used: number; failed: number; available: number | null; truncated: boolean }
}
export interface SavedPalette {
  id: string; name: string; colors: Color[]; source_id: string | null; source_kind: Source['kind'] | null; source_title: string | null
  source_thumb_url: string | null; collection_id: string | null; note: string; created_at: string; updated_at: string
}
export interface Collection { id: string; name: string; palette_count: number; created_at: string }
/** setup: 'needed' when app keys can be pasted in the app, 'saved' when they were, null when the installation decides. */
export interface PinterestStatus { mode: 'live' | 'sample' | 'unavailable'; connected: boolean; username: string | null; scopes: string[]; reason: string | null; setup: 'needed' | 'saved' | null; redirect_uri: string | null }
export interface Board { id: string; name: string; description: string | null; pin_count: number | null; privacy: string; cover_url: string | null; thumbnail_urls: string[]; url: string }
export interface Pin { id: string; title: string | null; description: string | null; alt_text: string | null; image_url: string | null; image_width: number | null; image_height: number | null; dominant_color: string | null; media_type: string; board_id: string | null; url: string; analysable: boolean }
export interface Page<T> { items: T[]; bookmark: string | null }
export interface VibePreset { id: string; label: string; text: string; group: string; preview: string[] }
export interface Session { csrf_token: string; llm_available: boolean; pinterest: PinterestStatus; preferences: Record<string, unknown> }
export type Scheme = 'complementary' | 'analogous' | 'triadic' | 'tetradic' | 'split' | 'monochromatic'
export interface Report {
  colors: { hex: string; rgb: number[]; hsl: number[]; oklch: number[]; temperature: number }[]
  pairs: { a: number; b: number; contrast: number; delta_e: number }[]
  harmony: { scheme: string; score: number; deviation: number; anchors: number[] }
  temperature: number; lightness_range: number; mean_chroma: number; balance: number; balance_parts: Record<string, number>
  why: { title: string; body: string }[]
  suggestions: { kind: 'contrast' | 'distinct' | 'balance' | 'harmony'; index: number; from: string; to: string; reason: string; before: number; after: number; unit: 'contrast' | 'delta_e' | 'score' }[]
}
export type Side = { colors: Color[] } | { source_id: string }
export interface Comparison {
  similarity: number; distance: number; shared: { a: number; b: number; delta_e: number }[]; only_a: number[]; only_b: number[]
  a: Color[]; b: Color[]; summary: string[]
}
