/** Everything the viewer says about a habit. One place, so the words stay the same everywhere. */
import { nice } from './picks'
import type { Habit, HabitKind, Roll } from './roll'

const SPELLED: Record<string, string> = {
  'zero-point': 'ZERO/point',
  'flash-drive': 'FLASH/drive',
  'frag-ment': 'FRAG/ment',
  'null-cmd': 'NULL/cmd',
}
export const ability = (a: string) => SPELLED[a] ?? a.replaceAll('-', ' ')

export const clock = (t: number) => {
  const s = Math.max(0, Math.round(t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const percent = (x: number) => `${Math.round(x * 100)}%`

export const nameOf = (roll: Roll, id: number | null) =>
  id === null ? '' : (roll.players.find((p) => p.id === id)?.name ?? roll.others[id] ?? String(id))

const own = (agent: string) => (nice(agent).endsWith('s') ? `${nice(agent)}'` : `${nice(agent)}'s`)
/** Players say "on A Site" and "in A Long". */
const room = (zone: string) => (zone.endsWith('Site') ? `on ${zone}` : `in ${zone}`)
const at = (t: number) => (t <= 1 ? 'when the barriers drop' : `at ${clock(t)}`)

export function sentence(roll: Roll, h: Habit): string {
  const who = nameOf(roll, h.player)
  switch (h.kind) {
    case 'setup':
      return `${who} sets ${own(h.agent)} ${ability(h.ability)} from ${h.zone}`
    case 'lineup':
      return `${who} opens with ${own(h.agent)} ${ability(h.ability)} from ${h.zone}`
    case 'post':
      return h.time[0] <= 1
        ? `${who} starts ${room(h.zone)} as ${nice(h.agent)}`
        : `${who} is ${room(h.zone)} ${at(h.time[0])} as ${nice(h.agent)}`
    case 'place':
      return `${h.many > 1 ? 'Two or more are' : 'Somebody is'} ${room(h.zone)} ${at(h.time[0])}`
    case 'empty':
      return `Nobody is ${room(h.zone)} ${at(h.time[0])}`
    case 'operator':
      return `The Operator is ${room(h.zone)} ${at(h.time[0])}`
    case 'site':
      return `They plant on ${h.zone.replace(' Site', '')}`
    case 'duel':
      return `The first fight of the round is ${room(h.zone)}`
  }
}

/** When exactly, for the kinds where the sentence does not say it. */
export function moment(h: Habit): string {
  if (h.kind === 'setup') return 'before the barriers drop'
  if (h.kind === 'lineup')
    return h.time[1] < 1
      ? 'as the barriers drop'
      : h.time[1] - h.time[0] < 1.5
        ? `at ${clock(h.time[0])}`
        : `between ${clock(h.time[0])} and ${clock(h.time[1])}`
  return ''
}

export const KINDS: Record<HabitKind, { title: string; long: string }> = {
  setup: { title: 'Setups', long: 'Traps, walls and turrets before the barriers drop' },
  lineup: { title: 'First utility', long: 'The same ability from the same spot in the first 25 seconds' },
  post: { title: 'Starting posts', long: 'Where one player stands' },
  place: { title: 'Rooms they hold', long: 'A room that is always taken' },
  empty: { title: 'Rooms they leave empty', long: 'A room that others hold and they do not' },
  operator: { title: 'Operator spots', long: 'Where the Operator stands' },
  site: { title: 'Favourite site', long: 'Where the bomb goes down' },
  duel: { title: 'First fight', long: 'Where the first kill happens' },
}

/** Where the app looks when a habit is opened. */
export function lookAt(h: Habit): { time: number; shutter: number } {
  if (h.kind === 'setup') return { time: 0, shutter: 2 }
  if (h.kind === 'lineup') return { time: Math.ceil(h.time[1]) + 1, shutter: 5 }
  if (h.kind === 'site') return { time: 45, shutter: 10 }
  if (h.kind === 'duel') return { time: 20, shutter: 10 }
  return { time: h.time[0] <= 1 ? 2 : h.time[0], shutter: 2 }
}
