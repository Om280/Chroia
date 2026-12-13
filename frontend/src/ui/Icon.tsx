/* One 16px grid, 1.5px strokes. */
const P = {
  lock: 'M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9z',
  unlock: 'M4.5 7V5a3.5 3.5 0 0 1 6.8-1.2M3.5 7h9v6.5h-9z',
  plus: 'M8 3v10M3 8h10',
  close: 'm4 4 8 8M12 4l-8 8',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3',
  undo: 'M6 3 2.5 6.5 6 10M3 6.5h6.5a4 4 0 0 1 0 8H7',
  redo: 'm10 3 3.5 3.5L10 10M13 6.5H6.5a4 4 0 0 0 0 8H9',
  refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9L13.5 5.700M13.500 2.500v3.200h-3.200',
  check: 'm3 8.500 3.500 3.500L13 4.500',
  arrow: 'M3 8h10M9 4l4 4-4 4',
  back: 'M13 8H3M7 4 3 8l4 4',
  down: 'm4 6 4 4 4-4',
  external: 'M6 3.500H3.500v9h9V10M9.500 3.500h3v3M12.500 3.500 7.500 8.500',
  image: 'M2.500 3h11v10h-11zM2.500 11l3.500-3.500 2.500 2.500 2-2 3 3M10.500 6h.01',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM10.700 10.700 14 14',
  trash: 'M3 4.500h10M6 4.500V3h4v1.500M4.500 4.500l.5 9h6l.5-9',
  drag: 'M6 3.500h.01M10 3.500h.01M6 8h.01M10 8h.01M6 12.500h.01M10 12.500h.01',
  sun: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1.500v1M8 13.500v1M1.500 8h1M13.500 8h1M3.400 3.400l.7.7M11.900 11.900l.7.7M3.400 12.600l.7-.7M11.900 4.100l.7-.7',
  moon: 'M13.500 9.500A6 6 0 0 1 6.500 2.500a6 6 0 1 0 7 7Z',
  menu: 'M2.500 5h11M2.500 11h11',
  save: 'M4 2.500h8v11l-4-3-4 3z',
  export: 'M8 10V2.500M5 5l3-3 3 3M3 9.500v4h10v-4',
  dots: 'M3.500 8h.01M8 8h.01M12.500 8h.01',
  eye: 'M1.500 8S4 3.500 8 3.500 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8ZM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  dropper: 'm9 4 3 3M10.500 2.800a1.900 1.900 0 0 1 2.700 2.700L11 7.700 8.300 5zM8.300 6 3.500 10.800V12.500h1.700L10 7.700',
} as const
export type IconName = keyof typeof P

export const Icon = ({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={name === 'drag' || name === 'dots' ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className ?? ''}`}>
    <path d={P[name]} />
  </svg>
)
