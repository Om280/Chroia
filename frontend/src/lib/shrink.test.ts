import { afterEach, expect, test, vi } from 'vitest'
import { shrink } from './shrink'

const big = (type = 'image/jpeg') => new File([new Uint8Array(5 * 1024 * 1024)], 'Harbour.jpg', { type })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('small pictures and ones the browser cannot draw go up untouched', async () => {
  const small = new File(['x'], 'a.png', { type: 'image/png' })
  expect(await shrink(small)).toBe(small)
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('no')))
  const tiff = big('image/tiff')
  expect(await shrink(tiff)).toBe(tiff)
})

test('large pictures get smaller until they fit, keeping shape and name', async () => {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 6000, height: 3000, close }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never)
  const sizes: string[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
    sizes.push(`${this.width}x${this.height}`)
    done(new Blob([new Uint8Array(sizes.length === 1 ? 4.5 * 1024 * 1024 : 900)], { type }))
  })
  const out = await shrink(big())
  expect(sizes).toEqual(['2400x1200', '1600x800'])
  expect([out.name, out.type, out.size]).toEqual(['Harbour.jpg', 'image/jpeg', 900])
  expect(close).toHaveBeenCalled()
})
