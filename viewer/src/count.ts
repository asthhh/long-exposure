/** Counting. The same questions as in darkroom/roll.py and habits.py, so the numbers agree. */
import { OUT, type Habit, type Roll, type Round, type Side } from './roll'

/** Everything since the barriers dropped. */
export const BULB = Infinity

export interface Tally {
  n: number
  N: number
}

/** Rounds of `pick` in which the followed players were in each room during the `shutter` seconds before `time`. */
export function rooms(
  roll: Roll,
  pick: readonly number[],
  time: number,
  shutter: number,
  slots: (round: Round) => readonly number[],
): { n: Uint16Array; N: number; lit: Uint8Array } {
  const zones = roll.floor.zones.length
  const n = new Uint16Array(zones)
  const lit = new Uint8Array(pick.length * zones)
  const t = Math.min(Math.floor(time), roll.seconds - 1)
  const from = Math.max(0, shutter === BULB ? 0 : t - shutter)
  let N = 0
  pick.forEach((i, k) => {
    const round = roll.rounds[i]!
    if (round.end <= t) return
    N++
    for (const p of slots(round)) {
      const at = (i * 10 + p) * roll.seconds
      for (let s = from; s <= t; s++) {
        const z = roll.zone[at + s]!
        if (z !== OUT) lit[k * zones + z] = 1
      }
    }
    for (let z = 0; z < zones; z++) n[z]! += lit[k * zones + z]!
  })
  return { n, N, lit }
}

/** How often other teams have somebody in this room at this moment. */
export function leagueRate(roll: Roll, side: Side, time: number, shutter: number, room: number): number {
  const kinds = roll.shutters.length + 1
  const i = shutter === BULB ? kinds - 1 : roll.shutters.indexOf(shutter)
  if (i < 0) return NaN
  const t = Math.max(0, Math.min(Math.floor(time), roll.seconds - 1))
  const zones = roll.floor.zones.length
  return roll.rate[((side * kinds + i) * roll.seconds + t) * zones + room]! / 255
}

/** The team's rate, pulled towards the league as if `pull` rounds of the average team had been seen as well. */
export const expect = (n: number, N: number, league: number, pull: number) => (n + pull * league) / (N + pull)

export function tally(h: Habit, pick: ReadonlySet<number>): Tally {
  let n = 0
  let N = 0
  for (const i of h.yes) if (pick.has(i)) n++
  for (const i of h.asked) if (pick.has(i)) N++
  return { n, N }
}

/** Small and repeatable: the same rounds always give the same answer. */
export function dice(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Difference {
  room: number
  a: Tally
  b: Tally
  /** how often shuffled rounds differ this much in any room */
  chance: number
}

/**
 * Two sets of rounds, room by room. With twenty-five rooms something always looks different, so every difference is
 * compared with the largest one that appears when the rounds are dealt into two piles at random.
 */
export function differences(
  roll: Roll,
  a: readonly number[],
  b: readonly number[],
  time: number,
  shutter: number,
  slots: (round: Round) => readonly number[],
  deals = 400,
): Difference[] {
  const zones = roll.floor.zones.length
  const t = Math.min(Math.floor(time), roll.seconds - 1)
  const runs = (list: readonly number[]) => list.filter((i) => roll.rounds[i]!.end > t)
  const A = runs(a)
  const B = runs(b)
  const all = [...A, ...B]
  if (!A.length || !B.length) return []
  const { lit } = rooms(roll, all, time, shutter, slots)
  const count = (order: ArrayLike<number>, size: number) => {
    const n = new Float64Array(zones)
    for (let k = 0; k < size; k++) for (let z = 0; z < zones; z++) n[z]! += lit[order[k]! * zones + z]!
    return n
  }
  const order = Uint16Array.from(all, (_, k) => k)
  const total = count(order, all.length)
  const inA = count(order, A.length)
  const gap = (n: Float64Array, z: number) => Math.abs(n[z]! / A.length - (total[z]! - n[z]!) / B.length)
  const largest: number[] = []
  const roll_ = dice(all.length * 7919 + A.length)
  for (let d = 0; d < deals; d++) {
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(roll_() * (k + 1))
      const x = order[k]!
      order[k] = order[j]!
      order[j] = x
    }
    const n = count(order, A.length)
    let top = 0
    for (let z = 0; z < zones; z++) top = Math.max(top, gap(n, z))
    largest.push(top)
  }
  const out: Difference[] = []
  for (let z = 0; z < zones; z++) {
    const g = gap(inA, z)
    if (g < 0.1) continue
    out.push({
      room: z,
      a: { n: inA[z]!, N: A.length },
      b: { n: total[z]! - inA[z]!, N: B.length },
      chance: (largest.filter((x) => x >= g - 1e-9).length + 1) / (deals + 1),
    })
  }
  return out.sort((x, y) => gap(inA, y.room) - gap(inA, x.room))
}
