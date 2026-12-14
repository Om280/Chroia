/** Vercel refuses request bodies over 4.5 MB. */
const LIMIT = 4 * 1024 * 1024

/** A smaller copy of a large picture. The engine samples far fewer pixels than this keeps, so the palette does not suffer. */
export async function shrink(file: File): Promise<File> {
  if (file.size <= LIMIT) return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file // a format this browser cannot draw, such as TIFF: let the server decide
  try {
    for (const side of [2400, 1600, 1000]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return file
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      // WebP keeps transparency; Safari answers with PNG instead, which the loop then makes small enough.
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.92))
      if (blob && blob.size <= LIMIT) return new File([blob], file.name, { type: blob.type })
    }
    return file
  } finally { bitmap.close() }
}
