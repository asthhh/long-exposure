/** The print: the picture, what is written on it, and the light meter that follows the pointer. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BULB, leagueRate, rooms, tally } from '../count'
import { Film } from '../film'
import { followed } from '../picks'
import { leave } from '../player'
import { roomAt, type Roll } from '../roll'
import { now, set, use, watch } from '../store'
import { css, COOL, lights, missing, shot, viewOf, WARM } from '../view'
import { nameOf, percent } from '../words'
import { write } from '../writing'

export function Print() {
  const roll = use((s) => s.roll)
  const picture = use((s) => s.picture)
  if (!roll || !picture) return <div className="picture" />
  return <Picture key={`${roll.team.id}-${roll.map}-${roll.cut}`} roll={roll} floor={picture} />
}

function Picture({ roll, floor }: { roll: Roll; floor: ImageBitmap }) {
  const box = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const [problem, setProblem] = useState('')
  const [pointer, setPointer] = useState<{ u: number; v: number } | null>(null)

  useLayoutEffect(() => {
    const canvas = light.current!
    let film: Film
    try {
      film = new Film(canvas, roll, floor)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      return
    }
    let colours: Uint8Array | null = null
    let gap: unknown[] = []
    let wanted = 0
    const draw = () => {
      wanted = 0
      const s = now()
      const v = viewOf(s)
      if (!v || s.roll !== roll || !canvas.width) return
      const c = lights(roll, v, s.follow, s.hues, s.others, s.hint)
      if (c !== colours) film.setWho((colours = c))
      if (s.negative) {
        const key = [v.rounds, Math.floor(s.time), s.shutter, s.follow]
        if (key.some((x, i) => x !== gap[i])) {
          gap = key
          film.setMissing(missing(roll, s, v.rounds), roll.densityCells)
        }
      }
      film.draw(shot(s, v))
      write(ink.current!, roll, s, v)
    }
    const ask = () => {
      if (!wanted) wanted = requestAnimationFrame(draw)
    }
    const fit = () => {
      const side = Math.round(box.current!.clientWidth * Math.min(2, devicePixelRatio || 1))
      if (!side) return
      for (const c of [canvas, ink.current!]) {
        c.width = side
        c.height = side
      }
      cancelAnimationFrame(wanted)
      draw()
    }
    const size = new ResizeObserver(fit)
    size.observe(box.current!)
    fit()
    const stop = watch(ask)
    const lost = (e: Event) => {
      e.preventDefault()
      setProblem('The graphics card lost the picture. Reload the page to develop it again.')
    }
    canvas.addEventListener('webglcontextlost', lost)
    return () => {
      stop()
      size.disconnect()
      cancelAnimationFrame(wanted)
      canvas.removeEventListener('webglcontextlost', lost)
      film.dispose()
    }
  }, [roll, floor])

  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    const u = (e.clientX - r.left) / r.width
    const v = (e.clientY - r.top) / r.height
    const room = roomAt(roll, u, v)
    set({ room })
    setPointer(room === null ? null : { u, v })
  }

  return (
    <div
      className="picture"
      ref={box}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => {
        set({ room: null })
        setPointer(null)
      }}
    >
      <canvas ref={light} role="img" aria-label="All rounds on top of each other: bright where the team is again and again" />
      <canvas ref={ink} aria-hidden />
      {problem && <p className="problem">{problem}</p>}
      {pointer && <Meter roll={roll} at={pointer} />}
    </div>
  )
}

/** How many rounds had somebody in this room, against the league. */
function Meter({ roll, at }: { roll: Roll; at: { u: number; v: number } }) {
  const room = use((s) => s.room)
  const time = use((s) => Math.max(0, Math.floor(s.time)))
  const shutter = use((s) => s.shutter)
  const follow = use((s) => s.follow)
  const side = use((s) => s.side)
  const v = use(viewOf)
  const read = useMemo(() => {
    if (room === null || !v) return null
    const slots = followed(follow)
    const a = rooms(roll, v.rounds, time, shutter, slots)
    const b = v.second.length ? rooms(roll, v.second, time, shutter, slots) : null
    const who = roll.players
      .slice(0, 6)
      .map((p) => ({ name: p.name, n: rooms(roll, v.rounds, time, shutter, followed(p.id)).n[room]! }))
      .filter((p) => p.n > 0)
      .sort((x, y) => y.n - x.n)
    return { a, b, who }
  }, [roll, room, time, shutter, follow, v])
  if (room === null || !read) return null
  const { a, b, who } = read
  const n = a.n[room]!
  const league = leagueRate(roll, side, time, shutter, room)
  const single = follow !== 'all'
  return (
    <div
      className={`meter${at.u > 0.62 ? ' left' : ''}${at.v > 0.74 ? ' up' : ''}`}
      style={{ left: `${at.u * 100}%`, top: `${at.v * 100}%` }}
    >
      <strong>{roll.floor.zones[room]!.name}</strong>
      <span>
        {b && <i style={{ background: css(WARM) }} />}
        {a.N ? `${n} of ${a.N} rounds` : 'All rounds are over'}
      </span>
      {b && (
        <span>
          <i style={{ background: css(COOL) }} />
          {b.N ? `${b.n[room]!} of ${b.N} rounds` : 'All rounds are over'}
        </span>
      )}
      {!b && !single && a.N > 0 && <span className="quiet">League {percent(league)}</span>}
      {!b && !single && who.length > 0 && a.N > 1 && <span className="quiet">{who.map((p) => `${p.name} ${p.n}`).join(', ')}</span>}
      {single && follow !== 'operator' && <span className="quiet">{nameOf(roll, follow as number)}</span>}
    </div>
  )
}

/** One line under the picture that says what is in it. */
export function Caption() {
  const s = use((x) => x)
  const v = viewOf(s)
  if (!s.roll || !v) return null
  const n = v.rounds.length
  const seconds = Math.max(0, Math.round(s.time))
  if (s.solo !== null) {
    const r = s.roll.rounds[s.solo]!
    return (
      <p className="caption">
        Round {r.number}, {r.won ? 'won' : 'lost'} after {Math.round(r.end)} seconds. Warm: {s.roll.team.name}. Cool: {r.against}. White
        square: the spike.{' '}
        <button type="button" onClick={leave}>
          Back to all rounds
        </button>
      </p>
    )
  }
  if (!n) return <p className="caption">No rounds are left. Take the pencil off some frames or choose other rounds.</p>
  if (v.habit) {
    const { n: yes, N } = tally(v.habit, new Set(v.rounds))
    const what =
      v.habit.kind === 'setup' || v.habit.kind === 'lineup'
        ? 'Every dot is the hand in one round, the line follows the aim. Where it lands is an estimate.'
        : 'Bright: the rounds in which it happened. Dim: the others.'
    return (
      <p className="caption">
        {yes} of {N} rounds. {what}
      </p>
    )
  }
  if (s.time < 0)
    return (
      <p className="caption">
        {n} rounds before the barriers drop. Every dot is a hand that sets a trap, a wall or a turret; the line follows the aim.
      </p>
    )
  const span =
    s.shutter === BULB
      ? `the first ${seconds} seconds`
      : `${Math.max(0, seconds - s.shutter)} to ${seconds} seconds after the barriers drop`
  if (v.second.length)
    return (
      <p className="caption">
        Two exposures, {span}: {n} rounds warm, {v.second.length} rounds cool, white where both are.
      </p>
    )
  if (s.negative)
    return (
      <p className="caption">
        The negative of {n} rounds, {span}. Red hatching: other teams are here, {s.roll.team.name} is not.
      </p>
    )
  return (
    <p className="caption">
      {n} rounds on top of each other, {span}. Bright: again and again. Faint: once. Point at a room to read its light.
    </p>
  )
}
