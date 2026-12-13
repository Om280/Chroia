export interface Box { x: number; y: number; w: number; h: number }

export const columnsFor = (width: number) => (width < 560 ? 2 : width < 900 ? 3 : width < 1280 ? 4 : 5)

/** Height over width. Pinterest may omit sizes, and extreme panoramas or strips are cropped. */
export const ratioOf = (p: { image_width: number | null; image_height: number | null }) =>
  p.image_width && p.image_height ? Math.min(2.6, Math.max(0.5, p.image_height / p.image_width)) : 1.25

/** Each item goes to the shortest column, so order reads left to right and adding items never moves earlier ones. */
export function masonry(ratios: number[], width: number, cols: number, gap: number, footer: number): { boxes: Box[]; height: number } {
  const w = (width - gap * (cols - 1)) / cols
  const ends = Array<number>(cols).fill(0)
  const boxes = ratios.map((r) => {
    // Half a pixel of tolerance keeps near-equal columns filling from the left.
    const low = Math.min(...ends)
    const col = ends.findIndex((e) => e <= low + 0.5)
    const box = { x: col * (w + gap), y: ends[col]!, w, h: w * r + footer }
    ends[col] = box.y + box.h + gap
    return box
  })
  return { boxes, height: Math.max(0, Math.max(...ends) - gap) }
}
