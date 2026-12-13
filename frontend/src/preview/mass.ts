/** A value on a spring, stepped by hand inside a loop. */
export class Mass {
  v = 0
  x: number
  private k: number
  private c: number
  constructor(x = 0, k = 60, c = 11) { this.x = x; this.k = k; this.c = c }
  to(target: number, dt: number) {
    // Small fixed steps keep a stiff spring stable on slow frames.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120)
      this.v += ((target - this.x) * this.k - this.v * this.c) * h
      this.x += this.v * h
    }
    return this.x
  }
}
