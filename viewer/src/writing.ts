/** What is written on the print: utility, kills, the bomb, and the circle around a habit. */
import { BULB, tally } from './count'
import { followed } from './picks'
import { toPicture, type Roll } from './roll'
import type { State } from './store'
import type { View } from './view'
import { ability, nameOf } from './words'

const TOOL = '116, 232, 206'
const RED = '#ff5a43'

export function write(canvas: HTMLCanvasElement, roll: Roll, s: State, v: View, scale?: number): void {
  const g = canvas.getContext('2d')!
  const size = canvas.width
  const px = scale ?? size / Math.max(1, canvas.clientWidth || size)
  g.clearRect(0, 0, size, size)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const at = (x: number, y: number) => {
    const p = toPicture(roll, x, y)
    return [p[0] * size, p[1] * size] as const
  }
  const solo = v.rounds.length === 1
  const h = v.habit
  if (s.names) rooms(g, roll, px, at, s.negative)
  const tool = h?.ability || s.ability
  if (s.utility || s.time < 0 || h?.ability || solo) casts(g, roll, s, v, tool || null, px, at, solo)
  if (solo) fights(g, roll, s, v.rounds[0]!, px, at)
  if (h && !solo) {
    const [x, y] = at(...h.at)
    const r = (h.ability ? 26 : 38) * px
    g.strokeStyle = RED
    g.lineWidth = 2.4 * px
    pencil(g, x, y, r, h.zone.length + h.n)
    const { n, N } = tally(h, new Set(v.rounds))
    const right = h.ability ? h.look[1] <= 0 : x < size * 0.7
    g.font = `${17 * px}px "Routed Gothic", sans-serif`
    g.textAlign = right ? 'left' : 'right'
    g.fillStyle = RED
    g.fillText(`${n} of ${N}`, x + (right ? 1 : -1) * r * 1.35, y + r * 1.05)
    if (h.kind === 'lineup') {
      // up in the picture is +x
      const [dx, dy] = [h.look[1], -h.look[0]]
      g.beginPath()
      g.moveTo(x + dx * r, y + dy * r)
      g.lineTo(x + dx * r * 2.3, y + dy * r * 2.3)
      g.stroke()
    }
  }
}

function rooms(
  g: CanvasRenderingContext2D,
  roll: Roll,
  px: number,
  at: (x: number, y: number) => readonly [number, number],
  negative: boolean,
): void {
  g.font = `${11.5 * px}px "Routed Gothic", sans-serif`
  g.textAlign = 'center'
  g.lineWidth = 3 * px
  g.strokeStyle = negative ? 'rgba(238, 242, 243, .85)' : 'rgba(8, 12, 18, .75)'
  g.fillStyle = negative ? '#33424e' : '#b9cbdc'
  for (const z of roll.floor.zones) {
    const [x, y] = at(...z.at)
    g.strokeText(z.name, x, y)
    g.fillText(z.name, x, y)
  }
}

/** A circle drawn by hand: it does not quite close. */
export function pencil(g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
  g.beginPath()
  const start = -1.9 + (seed % 7) * 0.12
  for (let i = 0; i <= 44; i++) {
    const a = start + (i / 44) * Math.PI * 2.16
    const wobble = 1 + 0.045 * Math.sin(a * 2 + seed) + 0.03 * Math.sin(a * 3.1 + seed * 1.7) + (i / 44) * 0.07
    const p = [x + Math.cos(a) * r * wobble * 1.08, y + Math.sin(a) * r * wobble * 0.95] as const
    if (i) g.lineTo(...p)
    else g.moveTo(...p)
  }
  g.stroke()
}

function casts(
  g: CanvasRenderingContext2D,
  roll: Roll,
  s: State,
  v: View,
  only: string | null,
  px: number,
  at: (x: number, y: number) => readonly [number, number],
  solo: boolean,
): void {
  const inside = new Set([...v.rounds, ...v.second])
  const slots = new Map<number, Set<number>>()
  const open = followed(s.follow)
  for (const i of inside) slots.set(i, new Set(open(roll.rounds[i]!)))
  const time = s.time
  const from = s.shutter === BULB ? -99 : Math.max(0, time) - s.shutter
  const many = v.rounds.length
  const faint = solo ? 1 : v.habit ? Math.min(1, 0.3 + 6 / Math.max(1, many)) : Math.min(1, 0.1 + 6 / Math.max(1, many))
  g.save()
  g.globalCompositeOperation = 'lighter'
  const c = roll.cast
  for (let k = 0; k < c.length / 10; k++) {
    const i = c[k * 10]!
    const p = c[k * 10 + 1]!
    if (!inside.has(i) || (!solo && !slots.get(i)!.has(p))) continue
    const name = roll.abilities[c[k * 10 + 2]!]!
    if (only && !solo ? name !== only : false) continue
    const buy = c[k * 10 + 3] === 0
    const t = c[k * 10 + 4]!
    if (t > time && !(v.habit?.kind === 'setup' && buy)) continue
    if (v.habit?.kind === 'setup' && !buy) continue
    if (v.habit?.kind === 'lineup' && (buy || t > 25)) continue
    const fresh = buy ? 1 : t >= from ? 1 : 0
    if (!fresh) continue
    const yes = !v.habit || solo || v.habit.yes.includes(i)
    const a = faint * (yes ? 1 : 0.25)
    const [x, y] = at(c[k * 10 + 5]!, c[k * 10 + 6]!)
    const [lx, ly] = at(roll.lands[k * 2]!, roll.lands[k * 2 + 1]!)
    g.strokeStyle = `rgba(${TOOL}, ${0.5 * a})`
    g.lineWidth = 1.1 * px
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(lx, ly)
    g.stroke()
    g.fillStyle = `rgba(${TOOL}, ${a})`
    g.beginPath()
    g.arc(x, y, 2.6 * px, 0, 7)
    g.fill()
    g.beginPath()
    g.arc(lx, ly, 1.5 * px, 0, 7)
    g.fill()
    if (solo && !buy && time - t < 2 && p < 5) label(g, ability(name), lx, ly - 8 * px, px, `rgb(${TOOL})`)
  }
  g.restore()
}

function fights(
  g: CanvasRenderingContext2D,
  roll: Roll,
  s: State,
  i: number,
  px: number,
  at: (x: number, y: number) => readonly [number, number],
): void {
  const r = roll.rounds[i]!
  const k = roll.kill
  g.lineWidth = 2 * px
  for (let n = 0; n < k.length / 9; n++) {
    if (k[n * 9] !== i || k[n * 9 + 4]! > s.time) continue
    const [x, y] = at(k[n * 9 + 7]!, k[n * 9 + 8]!)
    const ours = k[n * 9 + 2]! < 5
    g.strokeStyle = ours ? '#ffb27a' : '#8cc4ff'
    const d = 5 * px
    g.beginPath()
    g.moveTo(x - d, y - d)
    g.lineTo(x + d, y + d)
    g.moveTo(x + d, y - d)
    g.lineTo(x - d, y + d)
    g.stroke()
  }
  if (r.plant !== null && r.plantAt && s.time >= r.plant) {
    const [x, y] = at(...r.plantAt)
    g.fillStyle = '#fff'
    g.fillRect(x - 5 * px, y - 5 * px, 10 * px, 10 * px)
  }
  const f = Math.min(r.frames[1] - 1, r.frames[0] + Math.round(Math.max(0, s.time) / roll.step))
  for (let p = 0; p < 10; p++) {
    const q = f * 10 + p
    if (!(roll.flag[q]! & 1)) continue
    const [x, y] = at(roll.pos[q * 2]!, roll.pos[q * 2 + 1]!)
    label(g, p < 5 ? nameOf(roll, r.players[p]!) : (r.agents[p] ?? ''), x, y + 17 * px, px, p < 5 ? '#ffd9b8' : '#a9cdf5')
  }
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, colour: string): void {
  g.save()
  g.globalCompositeOperation = 'source-over'
  g.font = `600 ${12 * px}px "Schibsted Grotesk Variable", sans-serif`
  g.textAlign = 'center'
  g.lineWidth = 3 * px
  g.strokeStyle = 'rgba(8, 12, 18, .8)'
  g.strokeText(text, x, y)
  g.fillStyle = colour
  g.fillText(text, x, y)
  g.restore()
}
