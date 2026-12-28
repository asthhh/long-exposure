/** The contact sheet: every round as a small frame. Look at one, or cross it out. */
import { useEffect, useRef } from 'react'
import { BULB } from '../count'
import { followed, longDay } from '../picks'
import { glide, leave, seek } from '../player'
import { ALIVE, roundKey, toPicture, type Roll, type Round } from '../roll'
import { cross, now, set, use } from '../store'
import { viewOf } from '../view'

const SIZE = 104

export function Contact() {
  const roll = use((s) => s.roll)
  const v = use(viewOf)
  const crossed = use((s) => s.marks.crossed)
  if (!roll || !v) return null
  const matches: { key: string; list: number[] }[] = []
  for (const i of v.sheet) {
    const key = roll.rounds[i]!.match
    const last = matches[matches.length - 1]
    if (last?.key === key) last.list.push(i)
    else matches.push({ key, list: [i] })
  }
  const out = new Set(crossed)
  return (
    <section className="contact" aria-label="Contact sheet">
      <header>
        <h2>Contact sheet</h2>
        <p>One frame is one round. Open a frame to watch the round behind the picture, cross it out to leave it out.</p>
      </header>
      {matches.map((m) => {
        const r = roll.rounds[m.list[0]!]!
        return (
          <div key={m.key} className={r.after ? 'strip new' : 'strip'}>
            <h3>
              {r.against} <span>{longDay(r.day)}</span>
            </h3>
            <div className="frames">
              {m.list.map((i) => (
                <Frame key={i} roll={roll} i={i} out={out.has(roundKey(roll.rounds[i]!))} />
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function Frame({ roll, i, out }: { roll: Roll; i: number; out: boolean }) {
  const r = roll.rounds[i]!
  const solo = use((s) => s.solo === i)
  const time = use((s) => (s.playing ? -1 : Math.round(Math.max(0, s.time))))
  const shutter = use((s) => s.shutter)
  const follow = use((s) => s.follow)
  const v = use(viewOf)
  const verdict = v?.habit ? (v.habit.yes.includes(i) ? 'yes' : v.habit.asked.includes(i) ? 'no' : 'off') : ''
  const ref = useRef<HTMLCanvasElement>(null)
  const last = useRef(20)
  if (time >= 0) last.current = time
  const t = last.current
  useEffect(() => {
    // small pictures wait until nothing else has to be drawn
    const id = setTimeout(
      () => ref.current && sketch(ref.current, roll, r, shutter === BULB ? 0 : Math.max(0, t - shutter), Math.max(t, 1), follow),
      60 + (i % 12) * 8,
    )
    return () => clearTimeout(id)
  }, [roll, r, t, shutter, follow, i])
  const name = `Round ${r.number}, ${r.won ? 'won' : 'lost'}${r.site ? `, bomb on ${r.site}` : ''}`
  return (
    <div
      className={`frame ${verdict}${solo ? ' solo' : ''}${out ? ' out' : ''}`}
      onPointerEnter={() => now().solo === null && set({ hint: i })}
      onPointerLeave={() => set({ hint: null })}
    >
      <button
        type="button"
        className="see"
        aria-pressed={solo}
        aria-label={`${name}. Watch it`}
        onClick={() => {
          if (solo) return leave()
          const h = now().habit ? viewOf(now())?.habit : null
          set({ solo: i, hint: null, shutter: 5, negative: false, room: null })
          if (h?.kind === 'setup') seek(0)
          else glide(Math.min(r.end, Math.max(now().time, 8)), 900)
          document.querySelector('.film')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        }}
      >
        <canvas ref={ref} width={SIZE * 2} height={SIZE * 2} />
        {out && (
          <svg className="cross" viewBox="0 0 100 100" aria-hidden>
            <path d="M14 18C38 40 62 63 88 84M85 13C64 36 38 62 12 87" />
          </svg>
        )}
      </button>
      <span className="edge">
        <em>{r.number}</em>
        <em>{r.site || '–'}</em>
        <em>{r.won ? 'won' : 'lost'}</em>
      </span>
      <button
        type="button"
        className="strike"
        aria-pressed={out}
        aria-label={`${name}. ${out ? 'Take it back in' : 'Leave it out'}`}
        onClick={() => cross(i)}
      >
        ×
      </button>
    </div>
  )
}

const grounds = new WeakMap<Roll, HTMLCanvasElement>()
/** The floor in the size of a frame, drawn once. */
function ground(roll: Roll): HTMLCanvasElement {
  let c = grounds.get(roll)
  if (!c) {
    c = document.createElement('canvas')
    c.width = c.height = SIZE * 2
    const g = c.getContext('2d')!
    g.fillStyle = '#0b1017'
    g.fillRect(0, 0, c.width, c.height)
    const { cells } = roll.floor
    const k = c.width / cells
    g.fillStyle = '#1d2b3b'
    for (let y = 0; y < cells; y++) {
      let from = -1
      for (let x = 0; x <= cells; x++) {
        const on = x < cells && roll.walk[y * cells + x]
        if (on && from < 0) from = x
        if (!on && from >= 0) {
          g.fillRect(from * k, y * k, (x - from) * k + 0.4, k + 0.4)
          from = -1
        }
      }
    }
    grounds.set(roll, c)
  }
  return c
}

export function sketch(
  canvas: HTMLCanvasElement,
  roll: Roll,
  r: Round,
  from: number,
  to: number,
  follow: Parameters<typeof followed>[0],
): void {
  const g = canvas.getContext('2d')!
  const size = canvas.width
  g.globalCompositeOperation = 'source-over'
  g.drawImage(ground(roll), 0, 0, size, size)
  g.globalCompositeOperation = 'lighter'
  g.lineWidth = size / 62
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = 'rgba(255, 158, 84, .82)'
  const a = r.frames[0] + Math.floor(from / roll.step)
  const b = Math.min(r.frames[1] - 1, r.frames[0] + Math.ceil(to / roll.step))
  for (const p of followed(follow)(r)) {
    g.beginPath()
    let pen = false
    let [px, py] = [0, 0]
    for (let f = a; f <= b; f++) {
      const q = f * 10 + p
      if (!(roll.flag[q]! & ALIVE)) break
      const [u, v] = toPicture(roll, roll.pos[q * 2]!, roll.pos[q * 2 + 1]!)
      if (pen && Math.hypot(u - px, v - py) < 0.03) g.lineTo(u * size, v * size)
      else g.moveTo(u * size, v * size)
      pen = true
      px = u
      py = v
    }
    if (!pen) continue
    g.stroke()
    g.fillStyle = '#fff1df'
    g.beginPath()
    g.arc(px * size, py * size, size / 48, 0, 7)
    g.fill()
  }
}
