/** What stays: the habits of this team, each with its rounds, the league and what to expect. */
import { useMemo } from 'react'
import { differences, expect, tally } from '../count'
import { followed, longDay } from '../picks'
import { glide, leave } from '../player'
import { habitKey, type Habit, type HabitKind, type Roll } from '../roll'
import { keep, set, use } from '../store'
import { css, COOL, viewOf, WARM } from '../view'
import { clock, KINDS, lookAt, moment, percent, sentence } from '../words'

const ORDER: HabitKind[] = ['setup', 'lineup', 'post', 'place', 'empty', 'operator', 'site', 'duel']

export function Habits() {
  const roll = use((s) => s.roll)
  const v = use(viewOf)
  const against = use((s) => s.against)
  if (!roll || !v) return null
  if (against !== null) return <Compare />
  const known = v.kept.filter((i) => !roll.rounds[i]!.after).length
  return (
    <section className="habits" aria-label="Habits">
      <Facts roll={roll} rounds={v.kept} />
      <Match roll={roll} />
      {v.habits.length === 0 && (
        <p className="empty">
          {known < 10
            ? `Only ${known} rounds are known before the cut. With fewer than ten, nothing is called a habit.`
            : 'Nothing here happens much more often than with other teams. That is a result too: do not prepare for a habit that is not there.'}
        </p>
      )}
      {ORDER.map((kind) => {
        const list = v.habits.filter((h) => h.kind === kind)
        if (!list.length) return null
        return (
          <div key={kind} className="kind">
            <h2>
              {KINDS[kind].title}
              <Lasting kind={kind} />
            </h2>
            <ul>
              {list.map((h) => (
                <Row key={habitKey(h)} roll={roll} h={h} />
              ))}
            </ul>
          </div>
        )
      })}
      {v.habits.length > 0 && (
        <p className="key">
          <Scale raw={0.8} league={0.2} next={0.6} />
          Ring: seen so far. Dot: expect next time. Line: league. Each tick is one round, dark when it happened.
        </p>
      )}
    </section>
  )
}

/** The plain numbers of the rounds in the picture. */
function Facts({ roll, rounds }: { roll: Roll; rounds: number[] }) {
  const list = rounds.map((i) => roll.rounds[i]!)
  if (!list.length) return null
  const plants = list.filter((r) => r.plant !== null)
  const when = plants.map((r) => r.plant!).sort((a, b) => a - b)[Math.floor(plants.length / 2)]
  const sites = [...new Set(plants.map((r) => r.site))].sort().map((s) => `${plants.filter((r) => r.site === s).length} on ${s}`)
  const side = list[0]!.side
  return (
    <p className="facts">
      {side === 0 ? 'Attack' : 'Defence'} won in {list.filter((r) => r.won).length} of {list.length} rounds.{' '}
      {plants.length > 0
        ? `The bomb went down in ${plants.length}: ${sites.join(', ')}${when !== undefined && plants.length > 2 ? `, half of them before ${clock(when)}` : ''}.`
        : 'The bomb never went down.'}
    </p>
  )
}

/** How much of what sets a team apart is still there in the next match. */
function Lasting({ kind }: { kind: HabitKind }) {
  const seen = use((s) => s.check?.kinds[kind])
  if (!seen) return null
  const left = (seen.came - seen.league) / (seen.looked_like - seen.league)
  return (
    <button type="button" className="lasting" title="How this was measured" onClick={() => set({ page: 'lasts' })}>
      keeps {percent(left)} in the next match
    </button>
  )
}

function Match({ roll }: { roll: Roll }) {
  const came = use((s) => s.came)
  const v = use(viewOf)!
  const next = roll.rounds.find((r) => r.after)
  if (!next || !roll.cut) return null
  let said = 0
  let yes = 0
  let asked = 0
  for (const h of v.habits) {
    const before = tally(h, new Set(h.asked.filter((i) => !roll.rounds[i]!.after)))
    const after = tally(h, new Set(h.asked.filter((i) => roll.rounds[i]!.after)))
    said += expect(before.n, before.N, h.league, h.pull) * after.N
    yes += after.n
    asked += after.N
  }
  return (
    <div className="match">
      <p>
        {came && asked > 0 ? (
          <>
            {next.against}, {longDay(next.day)}: expected {percent(said / asked)}, came {percent(yes / asked)}.
          </>
        ) : (
          <>
            On {longDay(next.day)} they played {next.against}.
          </>
        )}
      </p>
      <button type="button" onClick={() => set({ came: !came, solo: null })}>
        {came ? 'Hide the match again' : 'Show what came back'}
      </button>
    </div>
  )
}

function Row({ roll, h }: { roll: Roll; h: Habit }) {
  const key = habitKey(h)
  const open = use((s) => s.habit === key)
  const kept = use((s) => s.marks.kept.includes(key))
  const came = use((s) => s.came)
  const v = use(viewOf)!
  const inPicture = useMemo(() => new Set(v.kept), [v])
  const before = useMemo(() => new Set(h.asked.filter((i) => inPicture.has(i) && !roll.rounds[i]!.after)), [h, inPicture, roll])
  const a = tally(h, before)
  const next = expect(a.n, a.N, h.league, h.pull)
  const after = tally(h, new Set(h.asked.filter((i) => roll.rounds[i]!.after)))
  const look = () => {
    if (open) return leave()
    const to = lookAt(h)
    set({
      habit: key,
      solo: null,
      shutter: to.shutter,
      negative: false,
      hues: false,
      follow: h.player ?? (h.kind === 'operator' ? 'operator' : 'all'),
    })
    glide(to.time)
  }
  return (
    <li className={open ? 'row on' : 'row'}>
      <button type="button" className="what" aria-pressed={open} onClick={look}>
        <span className="said">{sentence(roll, h)}</span>
        <span className="when">{moment(h)}</span>
        <Ticks roll={roll} h={h} known={before} came={came} />
      </button>
      <div className="numbers">
        <b className={kept ? 'kept' : ''}>
          {a.n} of {a.N}
          {kept && <Pencil />}
        </b>
        <Scale raw={a.N ? a.n / a.N : 0} league={h.league} next={next} />
        <span>expect {percent(next)}</span>
        {came && <span className="after">{after.N ? `then ${after.n} of ${after.N}` : 'then not played'}</span>}
      </div>
      <button
        type="button"
        className="keep"
        aria-pressed={kept}
        onClick={() => keep(key)}
        title={kept ? 'Take it off the match card' : 'Put it on the match card'}
      >
        {kept ? 'Kept' : 'Keep'}
      </button>
    </li>
  )
}

function Pencil() {
  return (
    <svg className="pencil" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
      <path d="M66 1C36-2 3 6 4 21c1 13 26 18 51 16 25-2 43-9 42-20C96 6 66 2 33 9" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Seen so far, the league, and what to expect, on one line from never to always. */
export function Scale({ raw, league, next }: { raw: number; league: number; next: number }) {
  const x = (v: number) => 4 + v * 92
  return (
    <svg
      className="scale"
      viewBox="0 0 100 12"
      role="img"
      aria-label={`Seen ${percent(raw)}, league ${percent(league)}, expect ${percent(next)}`}
    >
      <line x1="4" x2="96" y1="6" y2="6" className="axis" />
      <line x1={x(raw)} x2={x(next)} y1="6" y2="6" className="fade" />
      <line x1={x(league)} x2={x(league)} y1="1.5" y2="10.5" className="league" />
      <circle cx={x(raw)} cy="6" r="3.1" className="raw" />
      <circle cx={x(next)} cy="6" r="3.4" className="next" />
    </svg>
  )
}

function Ticks({ roll, h, known, came }: { roll: Roll; h: Habit; known: ReadonlySet<number>; came: boolean }) {
  const yes = new Set(h.yes)
  const list = h.asked.filter((i) => known.has(i) || (came && roll.rounds[i]!.after))
  let x = 0
  let match = ''
  const step = list.length > 90 ? 3 : 4
  const bars = list.map((i) => {
    const r = roll.rounds[i]!
    if (match && r.match !== match) x += r.after ? 10 : 4
    match = r.match
    const at = x
    x += step
    return (
      <rect
        key={i}
        x={at}
        y={yes.has(i) ? 0 : 5}
        width={step - 1}
        height={yes.has(i) ? 14 : 4}
        className={`${yes.has(i) ? 'yes' : 'no'}${r.after ? ' new' : ''}`}
      />
    )
  })
  return (
    <svg className="ticks" viewBox={`0 0 ${Math.max(x, 1)} 14`} style={{ width: x }} aria-hidden>
      {bars}
    </svg>
  )
}

/** Two exposures: which rooms differ, and whether shuffled rounds would differ as much. */
function Compare() {
  const roll = use((s) => s.roll)!
  const v = use(viewOf)!
  const time = use((s) => Math.max(0, Math.floor(s.time)))
  const shutter = use((s) => s.shutter)
  const follow = use((s) => s.follow)
  const pick = use((s) => s.pick)
  const against = use((s) => s.against)
  const list = useMemo(() => differences(roll, v.rounds, v.second, time, shutter, followed(follow)), [roll, v, time, shutter, follow])
  const name = (id: string | null) => v.picks.find((p) => p.id === id)?.label ?? ''
  return (
    <section className="habits" aria-label="Differences">
      <div className="kind">
        <h2>Where the two exposures differ</h2>
        <p className="legend">
          <i style={{ background: css(WARM) }} /> {name(pick)}, {v.rounds.length}
          <i style={{ background: css(COOL) }} /> {name(against)}, {v.second.length}
        </p>
        {!v.rounds.length || !v.second.length ? (
          <p className="empty">One of the two sets is empty. Choose other rounds in the sentence.</p>
        ) : list.length === 0 ? (
          <p className="empty">At this moment both sets of rounds look the same. Move the clock.</p>
        ) : (
          <ul>
            {list.slice(0, 9).map((d) => (
              <li key={d.room} className="row pair" onPointerEnter={() => set({ room: d.room })} onPointerLeave={() => set({ room: null })}>
                <span className="said">{roll.floor.zones[d.room]!.name}</span>
                <Bar n={d.a.n} N={d.a.N} colour={css(WARM)} />
                <Bar n={d.b.n} N={d.b.N} colour={css(COOL)} />
                <span className={d.chance <= 0.05 ? 'sure' : 'chance'}>{d.chance <= 0.05 ? 'More than chance' : 'Could be chance'}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="key">
          Every difference is compared with 400 random splits of the same rounds. “More than chance” means that at most one split in twenty
          shows a gap this big in any room.
        </p>
      </div>
    </section>
  )
}

function Bar({ n, N, colour }: { n: number; N: number; colour: string }) {
  return (
    <span className="bar">
      <i style={{ width: `${(n / Math.max(1, N)) * 100}%`, background: colour }} />
      <em>
        {n} of {N}
      </em>
    </span>
  )
}
