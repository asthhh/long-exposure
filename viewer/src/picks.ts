/** Which rounds are held over the film, and whose light is on. */
import type { Roll, Round, Side } from './roll'

export interface Pick {
  id: string
  /** reads on after "in" */
  label: string
  group: string
  test: (r: Round, i: number, roll: Roll) => boolean
}

const FULL_BUY = 19_500 // five rifles with armour
const SAVE = 10_000

const before = (roll: Roll, i: number): Round | null => {
  const r = roll.rounds[i]!
  const p = roll.rounds[i - 1]
  return p && p.match === r.match && p.game === r.game ? p : null
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

export function picks(roll: Roll, side: Side): Pick[] {
  const us = roll.team.name
  const list: Pick[] = [
    { id: 'all', label: 'all rounds', group: '', test: () => true },
    { id: 'won', label: 'rounds they won', group: 'Result', test: (r) => r.won },
    { id: 'lost', label: 'rounds they lost', group: 'Result', test: (r) => !r.won },
    { id: 'after-win', label: 'rounds after a win', group: 'Result', test: (_, i, x) => !!before(x, i)?.won },
    { id: 'after-loss', label: 'rounds after a loss', group: 'Result', test: (_, i, x) => before(x, i)?.won === false },
    { id: 'behind', label: 'rounds while behind', group: 'Result', test: (r) => r.lead < 0 },
  ]
  const sites = [...new Set(roll.rounds.filter((r) => r.site).map((r) => r.site))].sort()
  for (const s of sites) {
    list.push({ id: `site-${s}`, label: `rounds with a plant on ${s}`, group: 'Bomb', test: (r) => r.site === s })
  }
  list.push(
    { id: 'no-plant', label: 'rounds without a plant', group: 'Bomb', test: (r) => !r.site },
    { id: 'pistol', label: 'pistol rounds', group: 'Money', test: (r) => r.number === 1 || r.number === 13 },
    { id: 'full', label: 'full buys', group: 'Money', test: (r) => r.worth[0] >= FULL_BUY },
    { id: 'half', label: 'half buys', group: 'Money', test: (r) => r.worth[0] < FULL_BUY && r.worth[0] >= SAVE },
    { id: 'save', label: 'saves', group: 'Money', test: (r) => r.worth[0] < SAVE },
    { id: 'operator', label: `rounds with their own Operator`, group: 'Money', test: (r) => r.operator.some((p) => p < 5) },
    { id: 'against-operator', label: 'rounds against an Operator', group: 'Money', test: (r) => r.operator.some((p) => p > 4) },
  )
  const seen = new Set<string>()
  for (const r of roll.rounds) {
    if (seen.has(r.match)) continue
    seen.add(r.match)
    list.push({
      id: `match-${r.match}`,
      label: `the match with ${r.against} (${day(r.day)})`,
      group: 'Match',
      test: (x) => x.match === r.match,
    })
  }
  const comps = new Map<string, number>()
  for (const r of roll.rounds) if (r.side === side) for (let p = 0; p < 5; p++) comps.set(r.agents[p]!, (comps.get(r.agents[p]!) ?? 0) + 1)
  const all = roll.rounds.filter((r) => r.side === side).length
  for (const [agent, n] of [...comps].sort((a, b) => b[1] - a[1])) {
    if (n < all && n >= 5)
      list.push({
        id: `agent-${agent}`,
        label: `rounds with ${nice(agent)}`,
        group: `${us} play`,
        test: (r) => r.agents.slice(0, 5).includes(agent),
      })
  }
  return list
}

export type Follow = 'all' | 'operator' | number

/** Slots 0–4 whose light is on in this round. */
export function followed(follow: Follow): (r: Round) => number[] {
  if (follow === 'all') return () => [0, 1, 2, 3, 4]
  if (follow === 'operator') return (r) => r.operator.filter((p) => p < 5)
  return (r) => {
    const p = r.players.indexOf(follow)
    return p >= 0 && p < 5 ? [p] : []
  }
}

const AGENTS: Record<string, string> = { 'kay/o': 'KAY/O' }
export const nice = (agent: string) => AGENTS[agent] ?? agent.charAt(0).toUpperCase() + agent.slice(1)
export const longDay = day
