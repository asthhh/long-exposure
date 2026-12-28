import { ask, json } from './ask'

/** Grease pencil marks: kept habits, crossed out rounds, notes. They stay on this computer. */
export interface Marks {
  /** habits for the match card */
  kept: string[]
  /** rounds that are left out */
  crossed: string[]
  notes: string
}

export const EMPTY: Marks = { kept: [], crossed: [], notes: '' }

export interface Drawer {
  load(roll: string): Promise<Marks>
  save(roll: string, marks: Marks): Promise<void>
}

const clean = (x: unknown): Marks => {
  const m = (x ?? {}) as Partial<Marks>
  const words = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [])
  return { kept: words(m.kept), crossed: words(m.crossed), notes: typeof m.notes === 'string' ? m.notes : '' }
}

/** The browser's own drawer. It can be full or forbidden; then marks live until the page closes. */
export function local(): Drawer {
  const memory = new Map<string, Marks>()
  const key = (roll: string) => `long-exposure/${roll}`
  return {
    async load(roll) {
      try {
        const text = localStorage.getItem(key(roll))
        if (text) return clean(JSON.parse(text))
      } catch {
        /* forbidden or broken */
      }
      return memory.get(roll) ?? EMPTY
    },
    async save(roll, marks) {
      memory.set(roll, marks)
      try {
        localStorage.setItem(key(roll), JSON.stringify(marks))
      } catch {
        /* still in memory */
      }
    },
  }
}

/** The database of the local server, so marks survive a change of browser. */
export function remote(base: string): Drawer {
  return {
    load: async (roll) => clean(await (await ask(`${base}/marks/${encodeURIComponent(roll)}`)).json()),
    save: async (roll, marks) => void (await ask(`${base}/marks/${encodeURIComponent(roll)}`, json('PUT', marks))),
  }
}
