/** The match card: one page for the players, made of the habits that were kept. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { expect, tally } from '../count'
import { Film } from '../film'
import { longDay, nice } from '../picks'
import { habitKey, roundKey, toPicture, type Habit, type Roll } from '../roll'
import { keep, mark, now, set, use } from '../store'
import { lightsFor, shot, viewFor } from '../view'
import { lookAt, moment, sentence } from '../words'
import { write } from '../writing'

export function Card() {
  const roll = use((s) => s.roll)
  const picture = use((s) => s.picture)
  const marks = use((s) => s.marks)
  if (!roll || !picture) return null
  const list = roll.habits.filter((h) => marks.kept.includes(habitKey(h)))
  const rival = roll.rounds.find((r) => r.after)
  return (
    <article className="card">
      <header>
        <h1>
          {roll.team.name} on {nice(roll.map)}
        </h1>
        <p>
          {rival && roll.cut ? `For the match on ${longDay(roll.cut)}. ` : ''}
          {roll.rounds.filter((r) => !r.after).length} rounds in {new Set(roll.rounds.filter((r) => !r.after).map((r) => r.match)).size}{' '}
          matches
          {roll.since ? ` since ${longDay(roll.since)} ${roll.since.slice(0, 4)}` : ''}.
        </p>
        {list.length > 0 && (
          <button type="button" className="print" onClick={() => window.print()}>
            Print or save as PDF
          </button>
        )}
      </header>
      {list.length === 0 ? (
        <div className="empty">
          <p>The card is empty. Go to the film and press Keep next to the habits your players should know.</p>
          <button type="button" onClick={() => set({ page: 'film' })}>
            Back to the film
          </button>
        </div>
      ) : (
        <>
          <Prints roll={roll} floor={picture} list={list} />
          <label className="notes">
            <span>What we do about it</span>
            <textarea
              rows={4}
              value={marks.notes}
              placeholder="For example: wait out the recon bolt in Garden, then take A Long together."
              onChange={(e) => mark((m) => ({ ...m, notes: e.target.value }))}
            />
          </label>
        </>
      )}
    </article>
  )
}

const LARGE = 1200
const PART = 0.56

/** One film draws all pictures, one after the other. */
function Prints({ roll, floor, list }: { roll: Roll; floor: ImageBitmap; list: Habit[] }) {
  const box = useRef<HTMLOListElement>(null)
  const [problem, setProblem] = useState('')
  const keys = list.map(habitKey).join('\n')
  const crossed = use((s) => s.marks.crossed)
  const facts = useMemo(
    () =>
      list.map((h) => {
        const known = tally(h, new Set(h.asked.filter((i) => !roll.rounds[i]!.after && !crossed.includes(roundKey(roll.rounds[i]!)))))
        return { ...known, next: expect(known.n, known.N, h.league, h.pull) }
      }),
    [roll, list, crossed],
  )
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = LARGE
    let film: Film
    try {
      film = new Film(canvas, roll, floor)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      return
    }
    const slots = box.current!.querySelectorAll('canvas')
    roll.habits
      .filter((h) => keys.split('\n').includes(habitKey(h)))
      .forEach((h, k) => {
        const to = lookAt(h)
        const follow = h.player ?? (h.kind === 'operator' ? ('operator' as const) : ('all' as const))
        const s = {
          ...now(),
          side: h.side,
          pick: 'all',
          against: null,
          came: false,
          habit: habitKey(h),
          solo: null,
          hint: null,
          room: null,
          follow,
          hues: false,
          others: false,
          negative: false,
          utility: false,
          names: true,
          time: to.time,
          shutter: to.shutter,
        }
        const v = viewFor(roll, s.side, s.pick, s.against, s.came, s.marks.crossed, s.habit, s.solo)
        film.setWho(lightsFor(roll, v, follow, false, false, null))
        film.draw(shot(s, v))
        const out = slots[k]
        if (!out) return
        const ink = document.createElement('canvas')
        ink.width = ink.height = LARGE
        write(ink, roll, s, v, 1.7)
        // the part of the map that matters, not the whole of it
        const [u, w] = toPicture(roll, ...h.at)
        const edge = (c: number) => Math.min(1 - PART, Math.max(0, c - PART / 2)) * LARGE
        out.width = out.height = 720
        const g = out.getContext('2d')!
        for (const layer of [canvas, ink])
          g.drawImage(layer, edge(u + h.look[1] * 0.06), edge(w - h.look[0] * 0.06), PART * LARGE, PART * LARGE, 0, 0, 720, 720)
      })
    film.dispose()
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  }, [roll, floor, keys])
  return (
    <ol ref={box} className="prints">
      {problem && <li className="empty">The pictures could not be printed. {problem}</li>}
      {list.map((h, k) => (
        <li key={habitKey(h)}>
          <canvas aria-hidden />
          <div>
            <p className="side">{h.side === 0 ? 'Attack' : 'Defence'}</p>
            <p className="said">{sentence(roll, h)}</p>
            <p className="fact">
              {moment(h) && `${moment(h).charAt(0).toUpperCase()}${moment(h).slice(1)}. `}
              Seen in {facts[k]!.n} of {facts[k]!.N} rounds. Count on it in {Math.round(facts[k]!.next * 10)} of 10.
            </p>
            <button type="button" onClick={() => keep(habitKey(h))}>
              Take off
            </button>
          </div>
        </li>
      ))}
    </ol>
  )
}
