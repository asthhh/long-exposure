/** What follows from the state: which rounds are in the picture and in which light. */
import { BULB } from './count'
import type { Shot } from './film'
import { followed, picks, type Follow, type Pick } from './picks'
import { habitKey, roundKey, type Habit, type Roll } from './roll'
import type { State } from './store'

export type Colour = readonly [number, number, number]
export const WARM: Colour = [255, 140, 54]
export const COOL: Colour = [72, 160, 255]
const OTHER: Colour = [104, 150, 205]
/** One hue for each player; checked for colour-blind eyes. */
export const HUES: readonly Colour[] = [
  [242, 158, 58],
  [47, 184, 154],
  [156, 130, 245],
  [232, 96, 127],
  [62, 151, 221],
]
export const css = (c: Colour) => `rgb(${c.join(' ')})`

export interface View {
  habit: Habit | null
  /** every round the sentence asks for, crossed out ones too */
  sheet: number[]
  /** the same without the crossed out ones: what is counted */
  kept: number[]
  /** the rounds in the picture: all that are kept, or a single one */
  rounds: number[]
  /** the second set in a double exposure */
  second: number[]
  picks: Pick[]
  /** habits of this side */
  habits: Habit[]
}

function once<A extends unknown[], T>(work: (...a: A) => T): (...a: A) => T {
  let last: A | undefined
  let value: T
  return (...a) => {
    if (!last || a.some((x, i) => x !== last![i])) {
      value = work(...a)
      last = a
    }
    return value
  }
}

export function viewFor(
  roll: Roll,
  side: State['side'],
  pick: string,
  against: string | null,
  came: boolean,
  crossed: string[],
  habit: string | null,
  solo: number | null,
): View {
  const list = picks(roll, side)
  const get = (id: string) => list.find((p) => p.id === id) ?? list[0]!
  const base = roll.rounds.flatMap((r, i) => (r.side === side && (came || !r.after) ? [i] : []))
  const only = (id: string) => base.filter((i) => get(id).test(roll.rounds[i]!, i, roll))
  const out = new Set(crossed)
  const sheet = only(pick)
  const stays = (i: number) => !out.has(roundKey(roll.rounds[i]!))
  const kept = sheet.filter(stays)
  const rounds = solo !== null ? [solo] : kept
  return {
    habit: habit === null ? null : (roll.habits.find((h) => habitKey(h) === habit) ?? null),
    sheet,
    kept,
    rounds,
    second: against !== null && solo === null ? only(against).filter((i) => stays(i) && !rounds.includes(i)) : [],
    picks: list,
    habits: roll.habits.filter((h) => h.side === side),
  }
}
const view = once(viewFor)

export const viewOf = (s: State): View | null =>
  s.roll ? view(s.roll, s.side, s.pick, s.against, s.came, s.marks.crossed, s.habit, s.solo) : null

/** Hue and strength for every player in every round, for Film.setWho. */
export function lightsFor(roll: Roll, v: View, follow: Follow, hues: boolean, others: boolean, hint: number | null): Uint8Array {
  const out = new Uint8Array(roll.rounds.length * 40)
  const slots = followed(follow)
  const put = (i: number, p: number, c: Colour, a: number) => out.set([c[0], c[1], c[2], Math.round(a * 255)], (i * 10 + p) * 4)
  const solo = v.rounds.length === 1
  const yes = v.habit && !solo ? new Set(v.habit.yes) : null
  const colour = new Map(roll.players.slice(0, 5).map((p, i) => [p.id, HUES[i]!]))
  const show = (list: number[], base: Colour) => {
    for (const i of list) {
      const r = roll.rounds[i]!
      const a = hint !== null && !solo ? (hint === i ? 1 : Math.max(0.012, 2 / list.length)) : yes && !yes.has(i) ? 0.12 : 1
      for (const p of slots(r)) put(i, p, hues ? (colour.get(r.players[p]!) ?? base) : base, a)
      if (solo || others) for (let p = 5; p < 10; p++) put(i, p, OTHER, solo ? 0.7 : 0.3 * a)
    }
  }
  show(v.rounds, WARM)
  show(v.second, COOL)
  return out
}
export const lights = once(lightsFor)

export function shot(s: State, v: View): Shot {
  const time = Math.max(0, s.time)
  const whole = s.shutter === BULB
  const solo = v.rounds.length === 1
  return {
    from: whole ? 0 : Math.max(0, time - s.shutter),
    to: time,
    rounds: s.hint !== null && !solo ? 5 : Math.max(v.rounds.length, v.second.length) * (s.follow === 'all' ? 1 : 0.55),
    ev: solo ? -1.5 : 0,
    negative: s.negative,
    fade: whole ? 0 : s.shutter >= 10 ? 0.55 : 0.85,
    room: s.room ?? -1,
    heads: s.time > 0,
  }
}

/**
 * Where the league spends its time in this moment and this team does not, 0–255 on the league's coarse grid.
 * Both are smoothed over a few metres, so a step to the side does not count as absence.
 */
export function missing(roll: Roll, s: State, rounds: number[]): Uint8Array {
  const n = roll.densityCells
  const out = new Uint8Array(n * n)
  if (!rounds.length) return out
  const time = Math.max(0, s.time)
  const from = s.shutter === BULB ? 0 : Math.max(0, time - s.shutter)
  const bins = roll.density.length / 2 / n / n
  const a = Math.floor(from / roll.league.bin)
  const b = Math.min(bins - 1, Math.floor(time / roll.league.bin))
  const league = new Float32Array(n * n)
  for (let k = a; k <= b; k++) {
    const at = (s.side * bins + k) * n * n
    for (let c = 0; c < n * n; c++) league[c]! += (roll.density[at + c]! / 255) ** 2 * roll.league.densityTop
  }
  const team = new Float32Array(n * n)
  const slots = followed(s.follow)
  const cell = (roll.floor.span / roll.floor.cells) * Math.round(roll.floor.cells / (n - 1) || 4)
  for (const i of rounds) {
    const r = roll.rounds[i]!
    const f0 = r.frames[0] + Math.floor(from / roll.step)
    const f1 = Math.min(r.frames[1] - 1, r.frames[0] + Math.floor(time / roll.step))
    for (let f = f0; f <= f1; f++) {
      for (const p of slots(r)) {
        const k = f * 10 + p
        if (!(roll.flag[k]! & 1)) continue
        const row = Math.floor((roll.floor.top - roll.pos[k * 2]!) / cell)
        const col = Math.floor((roll.pos[k * 2 + 1]! - roll.floor.left) / cell)
        if (row >= 0 && col >= 0 && row < n && col < n) team[row * n + col]! += roll.step / roll.league.bin / rounds.length
      }
    }
  }
  const L = blur(league, n)
  const T = blur(team, n)
  let top = 0
  for (const x of L) top = Math.max(top, x)
  for (let c = 0; c < n * n; c++) {
    const share = L[c]! > top * 0.03 ? Math.max(0, 1 - (T[c]! / L[c]!) * 2.2) : 0
    out[c] = Math.round(255 * share * Math.min(1, (L[c]! / top) * 3.2))
  }
  return out
}

function blur(a: Float32Array, n: number): Float32Array {
  let from = a
  for (let pass = 0; pass < 2; pass++) {
    const to = new Float32Array(n * n)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let sum = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy
            const xx = x + dx
            if (yy >= 0 && xx >= 0 && yy < n && xx < n) sum += from[yy * n + xx]! * (dx && dy ? 1 : dx || dy ? 2 : 4)
          }
        }
        to[y * n + x] = sum / 16
      }
    }
    from = to
  }
  return from
}
