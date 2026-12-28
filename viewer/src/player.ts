/** Time. Playing, and the short moment when a new roll develops. */
import { BULB } from './count'
import { LAST, now, set } from './store'
import { viewOf } from './view'

const SPEED = 5 // seconds of the round in one second

let frame = 0
let last = 0
let goal: { from: number; to: number; ms: number; started: number; done?: () => void } | null = null

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The last moment at which a round of the picture is still running. */
export function end(): number {
  const s = now()
  const v = viewOf(s)
  if (!s.roll || !v) return LAST
  let t = 0
  for (const i of [...v.rounds, ...v.second]) t = Math.max(t, s.roll.rounds[i]!.end)
  return Math.min(LAST, Math.max(1, t))
}

function tick(ms: number): void {
  const s = now()
  const dt = Math.min(0.1, (ms - last) / 1000)
  last = ms
  if (goal) {
    goal.started ||= ms
    const u = Math.min(1, (ms - goal.started) / goal.ms)
    const smooth = u * u * (3 - 2 * u)
    set({ time: goal.from + (goal.to - goal.from) * smooth })
    if (u >= 1) {
      const { done } = goal
      goal = null
      done?.()
    }
  } else if (s.playing) {
    const stop = end()
    const time = s.time + dt * (s.solo !== null ? SPEED * 0.7 : s.time < 0 ? 12 : SPEED)
    set(time >= stop ? { time: stop, playing: false } : { time })
  }
  frame = goal || now().playing ? requestAnimationFrame(tick) : 0
}

function run(): void {
  if (!frame) {
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
}

export function play(): void {
  const s = now()
  goal = null
  set({ playing: true, time: s.time >= end() - 0.5 ? 0 : s.time })
  run()
}

export function pause(): void {
  goal = null
  set({ playing: false })
}

export function seek(time: number): void {
  goal = null
  set({ time, playing: false })
}

/** Runs to a moment instead of jumping, so the eye can follow. */
export function glide(to: number, ms = 700, done?: () => void): void {
  if (calm()) {
    goal = null
    set({ time: to, playing: false })
    done?.()
    return
  }
  goal = { from: now().time, to, ms, started: 0, done }
  set({ playing: false })
  run()
}

/** Back from a habit or a single round to the whole picture. */
export function leave(): void {
  set({ habit: null, solo: null, ability: null, follow: 'all', shutter: BULB })
  glide(20)
}

/** The first look at a roll: the light of all rounds arrives on the film. */
export function develop(): void {
  set({ shutter: BULB, time: calm() ? 20 : 0 })
  if (!calm()) glide(20, 2600)
}
