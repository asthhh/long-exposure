/** Cuts all paths into short pieces, sorted by time, so that a moment is one run of the buffer. */
import { ALIVE, GUESS, type Roll } from './roll'

export const BYTES = 16
/** Units a second. Nobody runs this fast: a faster step is a teleport and leaves no trail. */
const FASTEST = 1150

export interface Pieces {
  data: ArrayBuffer
  /** first piece of every frame; one more entry at the end */
  start: Uint32Array
  count: number
}

export function pieces(roll: Roll): Pieces {
  const { pos, flag, rounds, step } = roll
  let frames = 0
  for (const r of rounds) frames = Math.max(frames, r.frames[1] - r.frames[0] - 1)
  frames = Math.max(frames, 0)
  const far = (FASTEST * step) ** 2
  const good = (f: number, p: number) => {
    const a = f * 10 + p
    const b = a + 10
    if (!(flag[a]! & ALIVE) || !(flag[b]! & ALIVE)) return false
    const dx = pos[b * 2]! - pos[a * 2]!
    const dy = pos[b * 2 + 1]! - pos[a * 2 + 1]!
    return dx * dx + dy * dy <= far
  }
  const start = new Uint32Array(frames + 1)
  for (let f = 0; f < frames; f++) {
    let n = 0
    for (const r of rounds) {
      const at = r.frames[0] + f
      if (at + 1 < r.frames[1]) for (let p = 0; p < 10; p++) if (good(at, p)) n++
    }
    start[f + 1] = start[f]! + n
  }
  const count = start[frames] ?? 0
  const data = new ArrayBuffer(count * BYTES)
  const i16 = new Int16Array(data)
  const u16 = new Uint16Array(data)
  const u8 = new Uint8Array(data)
  let k = 0
  for (let f = 0; f < frames; f++) {
    rounds.forEach((r, i) => {
      const at = r.frames[0] + f
      if (at + 1 >= r.frames[1]) return
      for (let p = 0; p < 10; p++) {
        if (!good(at, p)) continue
        const a = (at * 10 + p) * 2
        i16[k * 8] = pos[a]!
        i16[k * 8 + 1] = pos[a + 1]!
        i16[k * 8 + 2] = pos[a + 20]!
        i16[k * 8 + 3] = pos[a + 21]!
        u16[k * 8 + 4] = f
        u16[k * 8 + 5] = i
        u8[k * BYTES + 12] = p
        u8[k * BYTES + 13] = (flag[at * 10 + p]! | flag[at * 10 + p + 10]!) & GUESS ? 1 : 0
        k++
      }
    })
  }
  return { data, start, count }
}
