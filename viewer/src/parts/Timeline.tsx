/** The edge of the film is the clock of the round. */
import { useMemo } from 'react'
import { BULB } from '../count'
import { pause, play, seek } from '../player'
import { FIRST, LAST, set, use } from '../store'
import { css, HUES, viewOf } from '../view'
import { clock } from '../words'

const at = (t: number) => `${((t - FIRST) / (LAST - FIRST)) * 100}%`

export function Timeline() {
  const time = use((s) => s.time)
  const shutter = use((s) => s.shutter)
  const roll = use((s) => s.roll)
  const v = use(viewOf)
  const plants = useMemo(() => {
    if (!roll || !v) return []
    return v.rounds.flatMap((i) => {
      const p = roll.rounds[i]!.plant
      return p !== null && p <= LAST ? [p] : []
    })
  }, [roll, v])
  const ticks = []
  for (let t = FIRST; t <= LAST; t += 5) ticks.push(t)
  const from = shutter === BULB ? 0 : Math.max(0, time - shutter)
  return (
    <div className="timeline">
      <span className="buy" style={{ width: at(0) }}>
        setup
      </span>
      {ticks.map((t) =>
        t < 0 ? null : (
          <span key={t} className={t % 10 ? 'tick' : 'tick long'} style={{ left: at(t) }}>
            {t % 20 === 0 ? clock(t) : ''}
          </span>
        ),
      )}
      {plants.map((t, k) => (
        <i key={k} className="plant" style={{ left: at(t) }} />
      ))}
      {time > 0 && <span className="open" style={{ left: at(from), width: `${((time - from) / (LAST - FIRST)) * 100}%` }} />}
      <span className="hand" style={{ left: at(time) }} />
      <input
        type="range"
        min={FIRST}
        max={LAST}
        step={0.5}
        value={time}
        aria-label="Moment of the round"
        aria-valuetext={time < 0 ? 'Setup, before the barriers drop' : `${Math.round(time)} seconds`}
        onChange={(e) => seek(Number(e.target.value))}
      />
    </div>
  )
}

const SHUTTERS = [2, 5, 10, 20, BULB]

export function Controls() {
  const playing = use((s) => s.playing)
  const time = use((s) => Math.round(s.time))
  const shutter = use((s) => s.shutter)
  const negative = use((s) => s.negative)
  const against = use((s) => s.against)
  const hues = use((s) => s.hues)
  const others = use((s) => s.others)
  const utility = use((s) => s.utility)
  const names = use((s) => s.names)
  const tool = use((s) => s.ability)
  const side = use((s) => s.side)
  const follow = use((s) => s.follow)
  const roll = use((s) => s.roll)
  const v = use(viewOf)
  const tools = useMemo(() => {
    if (!roll || !v) return []
    const rounds = new Set(v.sheet)
    const n = new Map<string, Set<number>>()
    for (let k = 0; k < roll.cast.length / 10; k++) {
      const i = roll.cast[k * 10]!
      if (roll.cast[k * 10 + 1]! > 4 || !rounds.has(i)) continue
      const a = roll.abilities[roll.cast[k * 10 + 2]!]!
      if (!n.has(a)) n.set(a, new Set())
      n.get(a)!.add(i)
    }
    return [...n].map(([a, r]) => [a, r.size] as const).sort((x, y) => y[1] - x[1])
  }, [roll, v])
  return (
    <div className="controls">
      <button type="button" className="play" onClick={playing ? pause : play}>
        <svg viewBox="0 0 16 16" aria-hidden>
          {playing ? <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" /> : <path d="M4 2.2 13.2 8 4 13.8z" />}
        </svg>
        {playing ? 'Pause' : 'Play'}
      </button>
      <span className="now">{time < 0 ? 'setup' : clock(time)}</span>
      <fieldset className="shutter">
        <legend>Shutter</legend>
        {SHUTTERS.map((x) => (
          <label key={x} title={x === BULB ? 'Everything since the barriers dropped' : `The last ${x} seconds`}>
            <input type="radio" name="shutter" checked={shutter === x} onChange={() => set({ shutter: x })} />
            <span>{x === BULB ? 'B' : `${x}″`}</span>
          </label>
        ))}
      </fieldset>
      <div className="switches">
        <Switch
          on={negative}
          onChange={(on) => set({ negative: on, against: null, habit: null })}
          label="Negative"
          title="Where others go and this team does not"
        />
        <Switch
          on={against !== null}
          onChange={(on) =>
            set({
              against: on ? (side === 0 ? 'lost' : 'won') : null,
              pick: on ? (side === 0 ? 'won' : 'lost') : 'all',
              negative: false,
              habit: null,
              solo: null,
              hues: false,
            })
          }
          label="Double exposure"
          title="Two sets of rounds in two lights"
        />
        <Switch on={hues} onChange={(on) => set({ hues: on })} label="Colours" title="One colour for each player" />
        <Switch on={others} onChange={(on) => set({ others: on })} label="Other team" title="The opponents, faintly" />
        <Switch on={names} onChange={(on) => set({ names: on })} label="Names" title="Write the names of the rooms on the print" />
        <Switch
          on={utility}
          onChange={(on) => set({ utility: on, ability: on ? tool : null })}
          label="Utility"
          title="Where abilities are used"
        />
        {utility && (
          <select aria-label="Which ability" value={tool ?? ''} onChange={(e) => set({ ability: e.target.value || null })}>
            <option value="">all abilities</option>
            {tools.map(([a, n]) => (
              <option key={a} value={a}>
                {a.replaceAll('-', ' ')} ({n} rounds)
              </option>
            ))}
          </select>
        )}
      </div>
      {hues && roll && (
        <ul className="people">
          {roll.players.slice(0, 5).map((p, i) => (
            <li key={p.id}>
              <button type="button" aria-pressed={follow === p.id} onClick={() => set({ follow: follow === p.id ? 'all' : p.id })}>
                <i style={{ background: css(HUES[i]!) }} />
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Switch({ on, onChange, label, title }: { on: boolean; onChange: (on: boolean) => void; label: string; title: string }) {
  return (
    <label className="switch" title={title}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}
