/** The question, as a sentence. Every underlined word can be changed. */
import { nice, longDay, type Follow } from '../picks'
import { develop } from '../player'
import { open, set, use } from '../store'
import { css, COOL, viewOf, WARM } from '../view'
import { Choice } from './Choice'

const mapName = (m: string) => nice(m)

export function Sentence({ onDevelop }: { onDevelop: () => void }) {
  const roll = use((s) => s.roll)
  const rolls = use((s) => s.rolls)
  const info = use((s) => s.info)
  const live = use((s) => s.source?.live ?? false)
  const side = use((s) => s.side)
  const pick = use((s) => s.pick)
  const against = use((s) => s.against)
  const follow = use((s) => s.follow)
  const came = use((s) => s.came)
  const v = use(viewOf)
  if (!roll || !v || !info) return null
  const people = roll.players.filter((p) =>
    v.sheet.some((i) => roll.rounds[i]!.players.indexOf(p.id) >= 0 && roll.rounds[i]!.players.indexOf(p.id) < 5),
  )
  const rounds = v.picks.map((p) => ({ id: p.id, label: p.label, group: p.group }))
  return (
    <h1 className="sentence">
      <Choice
        label="Team and map"
        value={info.id}
        options={[
          ...rolls.map((r) => ({ id: r.id, label: `${r.team} on ${mapName(r.map)}` })),
          ...(live ? [{ id: '+', label: 'Develop another roll…' }] : []),
        ]}
        onChange={(id) => {
          if (id === '+') return onDevelop()
          const next = rolls.find((r) => r.id === id)
          if (next) void open(next)
        }}
      />{' '}
      <Choice
        label="Side"
        value={String(side)}
        options={[
          { id: '1', label: 'defending' },
          { id: '0', label: 'attacking' },
        ]}
        onChange={(id) => {
          set({ side: id === '0' ? 0 : 1, pick: 'all', against: null, habit: null, solo: null, ability: null })
          develop()
        }}
      />
      , in {against !== null && <i className="lamp" style={{ background: css(WARM) }} />}
      <Choice label="Rounds" value={pick} options={rounds} onChange={(id) => set({ pick: id, habit: null, solo: null })} />
      {against !== null && (
        <>
          {' '}
          against <i className="lamp" style={{ background: css(COOL) }} />
          <Choice
            label="Rounds in the second exposure"
            value={against}
            options={rounds}
            onChange={(id) => set({ against: id, habit: null, solo: null })}
          />
        </>
      )}
      , following{' '}
      <Choice
        label="Whose light is on"
        value={String(follow)}
        options={[
          { id: 'all', label: 'everyone' },
          { id: 'operator', label: 'the Operator' },
          ...people.map((p) => ({ id: String(p.id), label: p.name })),
        ]}
        onChange={(id) => set({ follow: (id === 'all' || id === 'operator' ? id : Number(id)) as Follow, habit: null })}
      />
      {roll.cut && <span className="until">{came ? `, with the match on ${longDay(roll.cut)}` : `, before ${longDay(roll.cut)}`}</span>}
    </h1>
  )
}
