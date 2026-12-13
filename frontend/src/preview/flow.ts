import { hexToOklab, oklchToHex } from '@/lib/color'
import type { Gradient, Point, Stop } from './gradient'
import { Mass } from './mass'

type Item = { key: string; hex: string }
interface Body { x: Mass; y: Mass; lab: [Mass, Mass, Mass] }
const REST = 0.02

const body = (x: number, y: number, hex: string): Body => {
  const [l, a, b] = hexToOklab(hex)
  return { x: new Mass(x, 210, 20), y: new Mass(y, 210, 20), lab: [new Mass(l, 120, 20), new Mass(a, 120, 20), new Mass(b, 120, 20)] }
}
const hexOf = ({ lab: [l, a, b] }: Body) => oklchToHex(Math.max(0, Math.min(1, l.x)), Math.hypot(a.x, b.x), ((Math.atan2(b.x, a.x) * 180) / Math.PI + 360) % 360)

/**
 * The gradient as it looks at this moment, chasing the one that was asked for. Every stop, point, angle and colour has
 * mass, so a drag trails and settles, and a new starting point flows out of the last instead of replacing it.
 */
export class Flow {
  private goal: Gradient
  private stops = new Map<string, Body>()
  private points = new Map<string, Body>()
  private angle: Mass
  private cx: Mass
  private cy: Mass
  private soft: Mass
  private warp: Mass
  private t = 0
  /** Points drift while this is on, and make way for a point that is dragged past them. */
  drift = false
  held: string | null = null

  constructor(g: Gradient) {
    this.goal = g
    this.angle = new Mass(g.angle, 95, 11)
    this.cx = new Mass(g.cx, 170, 17)
    this.cy = new Mass(g.cy, 170, 17)
    this.soft = new Mass(g.soft, 170, 24)
    this.warp = new Mass(g.warp, 170, 24)
    this.aim(g)
  }

  aim(g: Gradient) {
    this.goal = g
    this.stops = Flow.carry(this.stops, g.stops, (s) => [s.at, 0])
    this.points = Flow.carry(this.points, g.points, (p) => [p.x, p.y])
  }
  /** Items keep their body by key. New ones take over a body nobody claims, in order, so a set of five becomes a set of three by merging. */
  private static carry<T extends Item>(old: Map<string, Body>, items: T[], at: (i: T) => [number, number]) {
    const next = new Map<string, Body>()
    const free = [...old].filter(([k]) => !items.some((i) => i.key === k)).map(([, b]) => b)
    const fresh = items.filter((i) => !old.has(i.key))
    for (const i of items) {
      const n = fresh.indexOf(i)
      const from = n >= 0 && free.length ? free[Math.round((n / Math.max(1, fresh.length - 1)) * (free.length - 1))] : undefined
      next.set(i.key, old.get(i.key) ?? (from ? body(from.x.x, from.y.x, hexOf(from)) : body(...at(i), i.hex)))
    }
    return next
  }

  /** Moves everything on by `dt` seconds. True once it has come to rest. */
  step(dt: number): boolean {
    const g = this.goal
    this.t += dt
    let rest = !this.drift || g.kind !== 'mesh'
    const run = (m: Mass, goal: number, scale = 1) => {
      m.to(goal, dt)
      if (Math.abs(m.x - goal) * scale > REST || Math.abs(m.v) * scale > REST * 10) rest = false
    }
    // Always the short way round.
    run(this.angle, this.angle.x + ((((g.angle - this.angle.x) % 360) + 540) % 360) - 180)
    run(this.cx, g.cx)
    run(this.cy, g.cy)
    run(this.soft, g.soft)
    run(this.warp, g.warp)
    const tint = (b: Body, hex: string) => hexToOklab(hex).forEach((v, i) => run(b.lab[i]!, v, 60))
    for (const s of g.stops) { const b = this.stops.get(s.key)!; run(b.x, s.at); tint(b, s.hex) }
    const held = this.drift && this.held ? this.points.get(this.held) : undefined
    g.points.forEach((p, i) => {
      const b = this.points.get(p.key)!
      const loose = this.drift && p.key !== this.held
      if (loose && held) {
        const near = Math.exp(-(((b.x.x - held.x.x) / 30) ** 2) - ((b.y.x - held.y.x) / 30) ** 2)
        b.x.v += held.x.v * near * dt * 9
        b.y.v += held.y.v * near * dt * 9
      }
      run(b.x, p.x + (loose ? Math.sin(this.t * (0.42 + (i % 4) * 0.09) + i * 2.4) * 9 : 0))
      run(b.y, p.y + (loose ? Math.cos(this.t * (0.36 + (i % 3) * 0.11) + i * 1.7) * 9 : 0))
      tint(b, p.hex)
    })
    return rest
  }

  /** What to draw. At rest this is exactly what was asked for. */
  now(rest = false): Gradient {
    const g = this.goal
    if (rest) return g
    const clamp = (n: number) => Math.max(0, Math.min(100, n))
    return {
      ...g, angle: this.angle.x, cx: this.cx.x, cy: this.cy.x, soft: clamp(this.soft.x), warp: clamp(this.warp.x),
      stops: g.stops.map((s): Stop => { const b = this.stops.get(s.key)!; return { ...s, at: clamp(b.x.x), hex: hexOf(b) } }),
      points: g.points.map((p): Point => { const b = this.points.get(p.key)!; return { ...p, x: b.x.x, y: b.y.x, hex: hexOf(b) } }),
    }
  }
}
