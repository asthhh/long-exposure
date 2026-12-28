import { describe, expect as that, it } from 'vitest'
import { BULB, dice, differences, expect, rooms, tally } from '../src/count'
import type { Habit, Roll, Round } from '../src/roll'
import { OUT } from '../src/roll'

/** A roll with `ways[round][second]` = room of the first player; the other nine are never seen. */
export function small(ways: number[][], zones = 3): Roll {
  const seconds = 20
  const zone = new Uint8Array(ways.length * 10 * seconds).fill(OUT)
  ways.forEach((w, i) => w.forEach((z, s) => (zone[i * 10 * seconds + s] = z)))
  const rounds = ways.map(
    (w, i) =>
      ({
        match: 'm',
        game: 1,
        number: i + 1,
        side: 0,
        end: w.length,
        players: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        operator: [],
      }) as unknown as Round,
  )
  return {
    rounds,
    zone,
    seconds,
    shutters: [0, 2],
    floor: { zones: Array.from({ length: zones }, (_, i) => ({ name: `Room ${i}` })) },
    rate: new Uint8Array(2 * 3 * seconds * zones).fill(51),
  } as unknown as Roll
}
const first = () => [0]

describe('rooms', () => {
  const roll = small([
    [0, 0, 1, 1, 1],
    [0, 2, 2, 2, 2],
    [0, 0],
  ])
  it('counts rounds with somebody in a room at one moment', () => {
    const r = rooms(roll, [0, 1, 2], 3, 0, first)
    that(r.N).toBe(2) // the third round is over
    that([...r.n]).toEqual([0, 1, 1])
  })
  it('leaves the shutter open', () => {
    that([...rooms(roll, [0, 1, 2], 3, 2, first).n]).toEqual([1, 1, 1])
    that([...rooms(roll, [0, 1, 2], 3, BULB, first).n]).toEqual([2, 1, 1])
  })
  it('counts nobody when nobody is followed', () => {
    that([...rooms(roll, [0, 1], 3, BULB, () => []).n]).toEqual([0, 0, 0])
  })
})

describe('expect', () => {
  it('lies between the team and the league', () => {
    that(expect(9, 12, 0.2, 10)).toBeCloseTo(11 / 22)
    that(expect(0, 0, 0.3, 10)).toBeCloseTo(0.3)
  })
})

describe('tally', () => {
  it('counts only rounds in the picture', () => {
    const h = { yes: [1, 2, 5], asked: [1, 2, 3, 4, 5] } as unknown as Habit
    that(tally(h, new Set([1, 3, 4]))).toEqual({ n: 1, N: 3 })
  })
})

describe('differences', () => {
  it('calls a clear gap more than chance', () => {
    const left = Array.from({ length: 12 }, () => [0, 0, 0, 0, 0, 0])
    const right = Array.from({ length: 12 }, () => [1, 1, 1, 1, 1, 1])
    const roll = small([...left, ...right])
    const a = left.map((_, i) => i)
    const b = right.map((_, i) => i + 12)
    const d = differences(roll, a, b, 4, 0, first)
    that(d.map((x) => x.room).sort()).toEqual([0, 1])
    that(d[0]!.a.n + d[0]!.b.n).toBe(12)
    that(d.every((x) => x.chance < 0.01)).toBe(true)
  })
  it('is wrong about pure noise in about one of twenty cases', () => {
    const rnd = dice(5)
    let alarms = 0
    for (let k = 0; k < 200; k++) {
      const roll = small(
        Array.from({ length: 24 }, () => {
          const z = Math.floor(rnd() * 6)
          return [z, z, z, z]
        }),
        6,
      )
      const all = Array.from({ length: 24 }, (_, i) => i)
      const d = differences(roll, all.slice(0, 12), all.slice(12), 2, 0, first, 100)
      if (d.some((x) => x.chance <= 0.05)) alarms++
    }
    that(alarms).toBeLessThan(200 * 0.1)
  })
  it('gives the same answer twice', () => {
    const roll = small(Array.from({ length: 20 }, (_, i) => [i % 3, i % 3, i % 3]))
    const all = Array.from({ length: 20 }, (_, i) => i)
    const ask = () => differences(roll, all.slice(0, 9), all.slice(9), 1, 0, first)
    that(ask()).toEqual(ask())
  })
  it('has nothing to say about an empty side', () => {
    that(differences(small([[0, 0]]), [0], [], 0, 0, first)).toEqual([])
  })
})
