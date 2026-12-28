/** The check: of everything that looks like a habit, how much is there again in the next match? */
import { useState } from 'react'
import type { HabitKind } from '../roll'
import { use } from '../store'
import { KINDS, percent } from '../words'

export function Lasts() {
  const check = use((s) => s.check)
  const [over, setOver] = useState<string | null>(null)
  if (!check) return null
  const rows = Object.entries(check.kinds)
    .map(([kind, x]) => ({ kind: kind as HabitKind, ...x, left: (x.came - x.league) / (x.looked_like - x.league) }))
    .sort((a, b) => b.left - a.left)
  const tested = rows.reduce((n, r) => n + r.tested_on, 0)
  const special = rows.reduce((n, r) => n + (r.looked_like - r.league) * r.tested_on, 0)
  const gone = 1 - rows.reduce((n, r) => n + (r.came - r.league) * r.tested_on, 0) / special
  const much = gone < 0.4 ? 'Some' : gone < 0.6 ? 'Half' : 'Most'
  const X = (v: number) => `${v * 100}%`
  return (
    <article className="lasts">
      <header>
        <h1>{much} of what looks like a habit is gone in the next match</h1>
        <p>
          For every match in the data, Long Exposure wrote down the habits a team had shown before it, and then looked at what the team did.{' '}
          {check.looked_at.toLocaleString('en-GB')} habits from {check.rounds.toLocaleString('en-GB')} rounds. Setups stay. A favourite site
          is hardly worth a sentence.
        </p>
      </header>
      <figure>
        <figcaption className="small-key">Ring: looked like. Dot: came back. Line: league.</figcaption>
        <div className="plot" role="img" aria-label="How often habits were seen, how often they came back, and the league">
          <div className="axis">
            <span />
            <span className="scale-x">
              {[0, 0.25, 0.5, 0.75, 1].map((v) => (
                <em key={v} style={{ left: X(v) }}>
                  {percent(v)}
                </em>
              ))}
            </span>
            <span className="left-head">what is left</span>
          </div>
          {rows.map((r) => (
            <div
              key={r.kind}
              className={over === r.kind ? 'line on' : 'line'}
              onPointerEnter={() => setOver(r.kind)}
              onPointerLeave={() => setOver(null)}
            >
              <span className="name">
                <b>{KINDS[r.kind].title}</b>
                <small>{KINDS[r.kind].long}</small>
              </span>
              <span className="track">
                <i className="span" style={{ left: X(Math.min(r.came, r.looked_like)), width: X(Math.abs(r.looked_like - r.came)) }} />
                <i className="league" style={{ left: X(r.league) }} />
                <i className="raw" style={{ left: X(r.looked_like) }} />
                <i className="came" style={{ left: X(r.came) }} />
                {r === rows[0] && (
                  <>
                    <em className="note" style={{ left: X(r.league) }}>
                      league
                    </em>
                    <em className="note" style={{ left: X(r.came) }}>
                      came back
                    </em>
                    <em className="note" style={{ left: X(r.looked_like) }}>
                      looked like
                    </em>
                  </>
                )}
                {over === r.kind && (
                  <span className="tip">
                    Looked like {percent(r.looked_like)}, said {percent(r.said)}, came {percent(r.came)} (between {percent(r.came_low)} and{' '}
                    {percent(r.came_high)}), league {percent(r.league)}. {r.tested_on.toLocaleString('en-GB')} habits in 2026.
                  </span>
                )}
              </span>
              <span className="left">{percent(r.left)}</span>
            </div>
          ))}
        </div>
      </figure>
      <div className="explain">
        <section>
          <h2>Where “expect” comes from</h2>
          <p>
            A team that did something in 9 of 12 rounds will not do it in 75% of the next ones. Long Exposure mixes the team’s rounds with
            rounds of the average team. How many are mixed in was measured on the matches of 2025, separately for each kind of habit, and
            then tested on {tested.toLocaleString('en-GB')} habits in matches of 2026 that were never used for it.
          </p>
        </section>
        <section>
          <h2>Said and came</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <th scope="col">Looked like</th>
                <th scope="col">Expected</th>
                <th scope="col">Came</th>
                <th scope="col">League</th>
                <th scope="col">Habits</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.kind}>
                  <th scope="row">{KINDS[r.kind].title}</th>
                  <td>{percent(r.looked_like)}</td>
                  <td>{percent(r.said)}</td>
                  <td>{percent(r.came)}</td>
                  <td>{percent(r.league)}</td>
                  <td>{r.tested_on.toLocaleString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </article>
  )
}
