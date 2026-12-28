import { useEffect, useState } from 'react'
import { BULB } from './count'
import { local, remote } from './marks'
import { longDay, nice } from './picks'
import { develop, leave, pause, play, seek } from './player'
import { Card } from './parts/Card'
import { Contact } from './parts/Contact'
import { Develop } from './parts/Develop'
import { Habits } from './parts/Habits'
import { Lasts } from './parts/Lasts'
import { Caption, Print } from './parts/Print'
import { Sentence } from './parts/Sentence'
import { Controls, Timeline } from './parts/Timeline'
import { source } from './sources'
import { now, open, set, use, type Page } from './store'

const PAGES: { id: Page; label: string }[] = [
  { id: 'film', label: 'Film' },
  { id: 'lasts', label: 'What lasts' },
  { id: 'card', label: 'Match card' },
]

async function begin(): Promise<void> {
  set({ status: 'loading', problem: '' })
  try {
    const s = await source()
    const shelf = await s.shelf()
    set({ source: s, drawer: s.live ? remote('api') : local(), rolls: shelf.rolls, check: shelf.check })
    const first = shelf.rolls[0]
    if (first) await open(first)
    else set({ status: 'ready' })
  } catch (e) {
    set({ status: 'failed', problem: e instanceof Error ? e.message : String(e) })
  }
}

export function App() {
  const page = use((s) => s.page)
  const status = use((s) => s.status)
  const problem = use((s) => s.problem)
  const trouble = use((s) => s.trouble)
  const kept = use((s) => s.marks.kept.length)
  const roll = use((s) => s.roll)
  const live = use((s) => s.source?.live ?? false)
  const [ordering, setOrdering] = useState(false)

  useEffect(() => void begin(), [])
  useEffect(() => {
    if (roll) develop()
  }, [roll])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement
      if (e.key === 'Escape' && now().page === 'film' && (now().habit || now().solo !== null)) return leave()
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(on.tagName) && !(on instanceof HTMLInputElement && on.type === 'range')) return
      if (now().page !== 'film' || e.ctrlKey || e.metaKey || e.altKey) return
      const s = now()
      if (e.key === ' ') {
        e.preventDefault()
        if (s.playing) pause()
        else play()
      } else if (e.key.toLowerCase() === 'n') set({ negative: !s.negative, against: null, habit: null })
      else if (/^[1-5]$/.test(e.key)) set({ shutter: [2, 5, 10, 20, BULB][Number(e.key) - 1]! })
      else if (e.key === 'ArrowLeft' && !(on instanceof HTMLInputElement)) seek(s.time - 1)
      else if (e.key === 'ArrowRight' && !(on instanceof HTMLInputElement)) seek(s.time + 1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <>
      <header className="top">
        <p className="brand">Long Exposure</p>
        <nav aria-label="Pages">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={page === p.id ? 'page' : undefined}
              onClick={() => (pause(), set({ page: p.id }))}
            >
              {p.label}
              {p.id === 'card' && kept > 0 && <b>{kept}</b>}
            </button>
          ))}
        </nav>
        {live && (
          <button type="button" className="order" onClick={() => setOrdering(true)}>
            Develop another roll
          </button>
        )}
      </header>
      {status === 'failed' ? (
        <main className="state">
          <h1>The film did not come out</h1>
          <p>{problem}</p>
          <button type="button" className="main" onClick={() => void begin()}>
            Try again
          </button>
        </main>
      ) : status === 'ready' && !roll ? (
        <main className="state">
          <h1>No film yet</h1>
          <p>Choose a team and a map. The darkroom reads their rounds and puts them on the table.</p>
          <button type="button" className="main" onClick={() => setOrdering(true)}>
            Develop the first roll
          </button>
        </main>
      ) : page === 'lasts' ? (
        <main>
          <Lasts />
        </main>
      ) : page === 'card' ? (
        <main>
          <Card />
        </main>
      ) : (
        <main className={status === 'loading' ? 'busy' : ''}>
          <div className="table">
            <div className="left-side">
              <div className="film">
                <div className="rebate">
                  <span>
                    {roll
                      ? `${roll.team.name}  ${nice(roll.map)}  ${roll.floor.points.toLocaleString('en-GB')} footsteps drew this map`
                      : 'Loading the film'}
                  </span>
                  <span className="glow">
                    once <i /> every round
                  </span>
                </div>
                <Print />
                <Timeline />
              </div>
              <Caption />
              <Controls />
            </div>
            <div className="right-side">
              <Sentence onDevelop={() => setOrdering(true)} />
              <Habits />
            </div>
          </div>
          <Contact />
        </main>
      )}
      {trouble && (
        <p className="toast" role="alert">
          {trouble}
        </p>
      )}
      {ordering && <Develop onClose={() => setOrdering(false)} />}
      <footer className="foot">
        <p>
          Data by GRID.{roll?.since ? ` Rounds since ${longDay(roll.since)} ${roll.since.slice(0, 4)}.` : ''} The maps are drawn only from
          where players stood. Not affiliated with or endorsed by Riot Games.
        </p>
        {page === 'film' && <p>Keys: space plays, 1 to 5 set the shutter, N makes the negative, Escape goes back to all rounds.</p>}
      </footer>
    </>
  )
}
