/** The state of the table: one object, changed only through `set`. */
import { useSyncExternalStore } from 'react'
import { BULB } from './count'
import { EMPTY, type Drawer, type Marks } from './marks'
import type { Follow } from './picks'
import { roundKey, type Roll, type Side } from './roll'
import type { Check, RollInfo, Source } from './sources'

export type Page = 'film' | 'lasts' | 'card'

export interface State {
  source: Source | null
  drawer: Drawer | null
  rolls: RollInfo[]
  check: Check | null
  /** the roll on the table */
  info: RollInfo | null
  roll: Roll | null
  picture: ImageBitmap | null
  status: 'loading' | 'ready' | 'failed'
  problem: string
  page: Page

  side: Side
  pick: string
  /** a second set of rounds in the other light */
  against: string | null
  follow: Follow

  /** seconds; below zero the barriers are still up */
  time: number
  shutter: number
  playing: boolean
  negative: boolean
  hues: boolean
  others: boolean
  utility: boolean
  names: boolean
  ability: string | null

  /** the habit, the round and the room that are looked at */
  habit: string | null
  solo: number | null
  room: number | null
  hint: number | null
  /** is the match after the cut shown? */
  came: boolean

  marks: Marks
  trouble: string
}

export const START: State = {
  source: null,
  drawer: null,
  rolls: [],
  check: null,
  info: null,
  roll: null,
  picture: null,
  status: 'loading',
  problem: '',
  page: 'film',
  side: 1,
  pick: 'all',
  against: null,
  follow: 'all',
  time: 20,
  shutter: BULB,
  playing: false,
  negative: false,
  hues: false,
  others: false,
  utility: false,
  names: false,
  ability: null,
  habit: null,
  solo: null,
  room: null,
  hint: null,
  came: false,
  marks: EMPTY,
  trouble: '',
}

let state = START
const listeners = new Set<() => void>()

export const now = () => state
export function set(change: Partial<State> | ((s: State) => Partial<State>)): void {
  const part = typeof change === 'function' ? change(state) : change
  let same = true
  for (const k in part) if (part[k as keyof State] !== state[k as keyof State]) same = false
  if (same) return
  state = { ...state, ...part }
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export function use<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state))
}
export const watch = subscribe

export const FIRST = -30
export const LAST = 100

const say = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function open(info: RollInfo): Promise<void> {
  const { source, drawer } = state
  if (!source || !drawer) return
  set({ status: 'loading', info, playing: false })
  try {
    const [roll, picture, marks] = await Promise.all([source.roll(info), source.picture(info.map), drawer.load(info.id)])
    if (state.info !== info) return
    set({
      roll,
      picture,
      marks,
      status: 'ready',
      problem: '',
      pick: 'all',
      against: null,
      follow: 'all',
      habit: null,
      solo: null,
      room: null,
      came: false,
      negative: false,
      ability: null,
      utility: false,
      time: 20,
      shutter: BULB,
    })
  } catch (e) {
    if (state.info === info) set({ status: 'failed', problem: say(e) })
  }
}

let saving: ReturnType<typeof setTimeout> | undefined
export function mark(change: (m: Marks) => Marks): void {
  const marks = change(state.marks)
  set({ marks })
  clearTimeout(saving)
  saving = setTimeout(() => {
    const { drawer, info } = state
    if (drawer && info)
      drawer.save(info.id, marks).then(
        () => set({ trouble: '' }),
        (e) => set({ trouble: say(e) }),
      )
  }, 300)
}

const turn = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key])
export const keep = (habit: string) => mark((m) => ({ ...m, kept: turn(m.kept, habit) }))
export const cross = (i: number) => {
  const { roll } = state
  if (roll) mark((m) => ({ ...m, crossed: turn(m.crossed, roundKey(roll.rounds[i]!)) }))
}
