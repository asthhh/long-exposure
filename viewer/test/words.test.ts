import { describe, expect, it } from 'vitest'
import { local } from '../src/marks'
import type { Habit, Roll } from '../src/roll'
import { ability, clock, moment, sentence } from '../src/words'

const roll = { players: [{ id: 7, name: 'evv' }], others: {} } as unknown as Roll
const habit = (h: Partial<Habit>): Habit => ({
  kind: 'place',
  side: 1,
  zone: 'A Long',
  at: [0, 0],
  time: [10, 10],
  many: 1,
  player: null,
  agent: '',
  ability: '',
  look: [0, 1],
  n: 1,
  N: 2,
  league: 0,
  leagueRounds: 0,
  pull: 1,
  yes: [],
  asked: [],
  ...h,
})

describe('sentences', () => {
  it('say who, what and where', () => {
    expect(
      sentence(roll, habit({ kind: 'setup', player: 7, agent: 'cypher', ability: 'trapwire', zone: 'C Lobby', time: [-20, -5] })),
    ).toBe("evv sets Cypher's trapwire from C Lobby")
    expect(sentence(roll, habit({ kind: 'lineup', player: 7, agent: 'kay/o', ability: 'zero-point' }))).toBe(
      "evv opens with KAY/O's ZERO/point from A Long",
    )
    expect(sentence(roll, habit({ kind: 'post', player: 7, agent: 'jett', time: [1, 1], zone: 'B Site' }))).toBe(
      'evv starts on B Site as Jett',
    )
  })
  it('say on a site and in a room', () => {
    expect(sentence(roll, habit({ many: 2, zone: 'A Site', time: [1, 1] }))).toBe('Two or more are on A Site when the barriers drop')
    expect(sentence(roll, habit({ kind: 'empty', time: [20, 20] }))).toBe('Nobody is in A Long at 0:20')
  })
  it('say when', () => {
    expect(moment(habit({ kind: 'lineup', time: [0.4, 0.6] }))).toBe('as the barriers drop')
    expect(moment(habit({ kind: 'lineup', time: [3, 9] }))).toBe('between 0:03 and 0:09')
    expect(clock(83.4)).toBe('1:23')
    expect(ability('toxic-screen')).toBe('toxic screen')
  })
})

describe('marks in the browser', () => {
  it('live on without storage', async () => {
    const d = local() // there is no localStorage here
    await d.save('a', { kept: ['x'], crossed: [], notes: 'n' })
    expect(await d.load('a')).toEqual({ kept: ['x'], crossed: [], notes: 'n' })
    expect(await d.load('b')).toEqual({ kept: [], crossed: [], notes: '' })
  })
})
