import { animate } from 'framer-motion'
import { curve } from '@/lib/motion'

export const FLIGHT = 0.62
/** A picture leaves its tile and lands in the tray. Its two axes are eased apart, so it travels on an arc. */
export function fly(src: string, from: DOMRect, to: DOMRect) {
  const img = new Image()
  img.src = src
  img.alt = ''
  Object.assign(img.style, { position: 'fixed', zIndex: '45', pointerEvents: 'none', objectFit: 'cover', left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, maxWidth: 'none' })
  document.body.append(img)
  const size = Math.max(from.width / to.width, 1)
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  void animate(img, { x: [dx, 0], y: [dy, 0], scale: [size, 1], rotate: [0, dx > 0 ? -9 : 9, 0] }, { duration: FLIGHT, x: { duration: FLIGHT, ease: curve.land }, y: { duration: FLIGHT, ease: curve.surge }, scale: { duration: FLIGHT, ease: curve.surge } }).then(() => img.remove())
}
