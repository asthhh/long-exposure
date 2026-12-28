import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { leagueRate, rooms, tally } from '../src/count'
import { followed, picks } from '../src/picks'
import { decode, roomAt, toPicture, type Roll } from '../src/roll'
import { BYTES, pieces } from '../src/segments'
import { sentence } from '../src/words'

function made(): ArrayBuffer {
  // two rounds of three and two frames: every player walks 100 units to the right in each frame
  const frames = 5
  const step = new Int16Array(frames * 20)
  for (let f = 0; f < frames; f++) for (let p = 0; p < 10; p++) step.set(f === 0 || f === 3 ? [p * 10, 1000] : [0, 100], (f * 10 + p) * 2)
  step[(4 * 10 + 9) * 2 + 1] = 5000 // the last player is teleported
  const flag = new Uint8Array(frames * 10).fill(1)
  flag[2 * 10 + 3] = 0 // one is dead in the third frame
  const parts: [string, string, number[], ArrayBufferView][] = [
    ['step', 'i2', [frames, 10, 2], step],
    ['flag', 'u1', [frames, 10], flag],
    ['zone', 'u1', [2, 10, 4], new Uint8Array(80)],
    ['cast', 'f4', [0, 10], new Float32Array(0)],
    ['lands', 'i2', [0, 2], new Int16Array(0)],
    ['kill', 'f4', [0, 9], new Float32Array(0)],
    ['rooms', 'u1', [2, 2], new Uint8Array([0, 1, 1, 1])],
    ['walk', 'u1', [2, 2], new Uint8Array([1, 1, 0, 1])],
    ['rate', 'u1', [2, 2, 4, 2], new Uint8Array(32)],
    ['density', 'u1', [2, 1, 3, 3], new Uint8Array(18)],
  ]
  let at = 0
  const arrays: Record<string, unknown> = {}
  for (const [name, type, shape, a] of parts) {
    arrays[name] = { type, shape, at }
    at += Math.ceil(a.byteLength / 4) * 4
  }
  const head = {
    floor: { top: 4000, left: 0, span: 4000, cells: 2, zones: [{ name: 'A' }, { name: 'B' }] },
    step: 0.25,
    shutters: [0],
    rounds: [{ frames: [0, 3] }, { frames: [3, 5] }],
    arrays,
  }
  let text = JSON.stringify(head)
  while (text.length % 4) text += ' '
  const out = new Uint8Array(8 + text.length + at)
  out.set(new TextEncoder().encode('LXR1'))
  new DataView(out.buffer).setUint32(4, text.length, true)
  out.set(new TextEncoder().encode(text), 8)
  let p = 8 + text.length
  for (const [, , , a] of parts) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), p)
    p += Math.ceil(a.byteLength / 4) * 4
  }
  return out.buffer
}

describe('decode', () => {
  const roll = decode(made())
  it('adds up the steps of each round', () => {
    expect([roll.pos[1], roll.pos[21], roll.pos[41], roll.pos[61], roll.pos[81]]).toEqual([1000, 1100, 1200, 1000, 1100])
  })
  it('refuses other files', () => {
    expect(() => decode(new TextEncoder().encode('PNG, not a film').buffer as ArrayBuffer)).toThrow('not a roll')
  })
  it('turns the map like the game does: +y to the right, +x up', () => {
    expect(toPicture(roll, 4000, 0)).toEqual([0, 0])
    expect(toPicture(roll, 0, 4000)).toEqual([1, 1])
  })
  it('knows the rooms, and that a wall is no room', () => {
    expect(roomAt(roll, 0.9, 0.1)).toBe(1)
    expect(roomAt(roll, 0.1, 0.9)).toBe(null)
    expect(roomAt(roll, 1.2, 0.5)).toBe(null)
  })
})

describe('pieces', () => {
  const p = pieces(decode(made()))
  it('sorts by moment and leaves out the dead and teleports', () => {
    // moment 0: ten in the first round and nine in the second; moment 1: nine who are alive
    expect([...p.start]).toEqual([0, 19, 28])
    expect(p.data.byteLength).toBe(28 * BYTES)
  })
  it('writes from, to, moment, round and player', () => {
    const i = new Int16Array(p.data, 0, 4)
    expect([...i]).toEqual([0, 1000, 0, 1100])
    expect(new Uint16Array(p.data, 19 * BYTES + 8, 2)[0]).toBe(1)
  })
})

const folder = join(import.meta.dirname, '..', 'public', 'rolls')
const real = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.lxr.gz')) : []

/** With real rolls at hand: the viewer has to count what Python counted. */
describe.skipIf(!real.length)('the rolls of the demo', () => {
  const rolls: Roll[] = real.map((f) => {
    const b = gunzipSync(readFileSync(join(folder, f)))
    return decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  })
  it('agree with Python about every room habit', () => {
    let looked = 0
    for (const roll of rolls) {
      for (const h of roll.habits) {
        if (h.kind !== 'place' && h.kind !== 'empty') continue
        if (h.many > 1) continue
        const known = h.asked.filter((i) => !roll.rounds[i]!.after)
        const room = roll.floor.zones.findIndex((z) => z.name === h.zone)
        const r = rooms(roll, known, h.time[0], 0, followed('all'))
        expect(r.N).toBe(h.N)
        expect(h.kind === 'place' ? r.n[room] : r.N - r.n[room]!).toBe(h.n)
        looked++
      }
    }
    expect(looked).toBeGreaterThan(3)
  })
  it('agree with Python about the league', () => {
    for (const roll of rolls) {
      for (const h of roll.habits) {
        if (h.kind !== 'place' || h.many > 1) continue
        const room = roll.floor.zones.findIndex((z) => z.name === h.zone)
        expect(Math.abs(leagueRate(roll, h.side, h.time[0], 0, room) - h.league)).toBeLessThan(0.02)
      }
    }
  })
  it('have habits with matching numbers and a sentence', () => {
    for (const roll of rolls) {
      for (const h of roll.habits) {
        const t = tally(h, new Set(h.asked.filter((i) => !roll.rounds[i]!.after)))
        expect(t).toEqual({ n: h.n, N: h.N })
        expect(sentence(roll, h)).not.toMatch(/undefined|null|NaN/)
      }
    }
  })
  it('offer only rounds that exist', () => {
    for (const roll of rolls) {
      for (const side of [0, 1] as const) {
        const list = picks(roll, side)
        expect(new Set(list.map((p) => p.id)).size).toBe(list.length)
        const won = roll.rounds.filter((r, i) => list.find((p) => p.id === 'won')!.test(r, i, roll)).length
        const lost = roll.rounds.filter((r, i) => list.find((p) => p.id === 'lost')!.test(r, i, roll)).length
        expect(won + lost).toBe(roll.rounds.length)
      }
    }
  })
})
