/** The film file written by darkroom/roll.py: a JSON header and flat arrays. */

export type Side = 0 | 1
export type Point = [number, number]

export interface Round {
  match: string
  day: string
  against: string
  game: number
  number: number
  /** 0 when the team of the roll attacks */
  side: Side
  won: boolean
  /** rounds ahead before this one */
  lead: number
  how: string
  /** seconds after the barriers drop */
  end: number
  plant: number | null
  site: string
  plantAt: Point | null
  /** five of the team, then five of the other team */
  players: number[]
  agents: string[]
  operator: number[]
  worth: [number, number]
  /** true for the match after the cut */
  after: boolean
  frames: [number, number]
}

export type HabitKind = 'setup' | 'lineup' | 'post' | 'place' | 'empty' | 'operator' | 'site' | 'duel'

export interface Habit {
  kind: HabitKind
  side: Side
  zone: string
  at: Point
  time: [number, number]
  many: number
  player: number | null
  agent: string
  ability: string
  look: Point
  n: number
  N: number
  league: number
  leagueRounds: number
  pull: number
  yes: number[]
  asked: number[]
}

export interface Zone {
  name: string
  site: string
  at: Point
}

export interface Head {
  team: { id: string; name: string }
  map: string
  cut: string | null
  since: string | null
  floor: { top: number; left: number; span: number; cells: number; points: number; zones: Zone[] }
  players: { id: number; name: string }[]
  others: Record<string, string>
  abilities: string[]
  weapons: string[]
  rounds: Round[]
  habits: Habit[]
  league: { rounds: [number, number]; teams: number; densityTop: number; bin: number }
  step: number
  shutters: number[]
}

export interface Roll extends Head {
  /** x, y in game units: frame × 10 players × 2 */
  pos: Int16Array
  /** 1 alive, 2 guessed between two sightings: frame × 10 */
  flag: Uint8Array
  /** room of every player at every full second: round × 10 × seconds, 255 when dead */
  zone: Uint8Array
  seconds: number
  /** round, player, ability, phase, time, x, y, look x, look y, look z */
  cast: Float32Array
  /** where it probably lies */
  lands: Int16Array
  /** round, killer, victim, weapon, time, from x, from y, to x, to y */
  kill: Float32Array
  /** room of every cell */
  rooms: Uint8Array
  walk: Uint8Array
  /** league: side × shutter × second × room, 0–255 */
  rate: Uint8Array
  /** league: side × bin × cell × cell, square root, 0–255 */
  density: Uint8Array
  densityCells: number
}

export const ALIVE = 1
export const GUESS = 2
export const OUT = 255

interface Plan {
  type: string
  shape: number[]
  at: number
}

export function decode(data: ArrayBuffer): Roll {
  const bytes = new Uint8Array(data)
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'LXR1') throw new Error('This is not a roll of film (wrong first bytes).')
  const size = new DataView(data).getUint32(4, true)
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + size))) as Head & { arrays: Record<string, Plan> }
  const base = 8 + size
  const part = (name: string) => {
    const p = head.arrays[name]
    if (!p) throw new Error(`The roll has no ${name}. It was made by another version of darkroom.`)
    const n = p.shape.reduce((a, b) => a * b, 1)
    const at = base + p.at
    if (p.type === 'i2') return new Int16Array(data, at, n)
    if (p.type === 'f4') return new Float32Array(data, at, n)
    return new Uint8Array(data, at, n)
  }
  const pos = new Int16Array(part('step') as Int16Array)
  for (const r of head.rounds) {
    for (let i = (r.frames[0] + 1) * 20; i < r.frames[1] * 20; i++) pos[i] = pos[i]! + pos[i - 20]!
  }
  return {
    ...head,
    pos,
    flag: part('flag') as Uint8Array,
    zone: part('zone') as Uint8Array,
    seconds: head.arrays.zone!.shape[2]!,
    cast: part('cast') as Float32Array,
    lands: part('lands') as Int16Array,
    kill: part('kill') as Float32Array,
    rooms: part('rooms') as Uint8Array,
    walk: part('walk') as Uint8Array,
    rate: part('rate') as Uint8Array,
    density: part('density') as Uint8Array,
    densityCells: head.arrays.density!.shape[2]!,
  }
}

/** From game units to the picture: 0–1 to the right and down. Up in the picture is +x in the game. */
export function toPicture(r: Pick<Head, 'floor'>, x: number, y: number): Point {
  return [(y - r.floor.left) / r.floor.span, (r.floor.top - x) / r.floor.span]
}

export function roomAt(r: Roll, u: number, v: number): number | null {
  const n = r.floor.cells
  const col = Math.floor(u * n)
  const row = Math.floor(v * n)
  if (col < 0 || row < 0 || col >= n || row >= n || !r.walk[row * n + col]) return null
  return r.rooms[row * n + col]!
}

/** A name for a round that stays the same when the roll is developed again. */
export const roundKey = (r: Round) => `${r.match}.${r.game}.${r.number}`

export const habitKey = (h: Habit) => [h.kind, h.side, h.zone, h.player ?? '', h.ability, h.many, Math.round(h.time[0])].join('.')
