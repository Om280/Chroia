import data from './works.json'

/* Palettes come from the Rust engine: run scripts/build_works.py to regenerate them. */
export interface Work { id: string; src: string; title: string; artist: string; date: string; url: string; focus: [number, number]; colors: { hex: string; weight: number }[] }
export const works = data as unknown as Work[]
