/**
 * Where rolls come from. The local server develops any team on demand; the demo ships a few finished rolls and works
 * from a folder or from one single HTML file. The rest of the viewer does not notice the difference.
 */
import { ask, json } from './ask'
import { decode, type Roll } from './roll'

export interface RollInfo {
  id: string
  team: string
  map: string
  cut: string
  since: string
  rounds: number
}

export interface Seen {
  pull: number
  learned_from: number
  tested_on: number
  looked_like: number
  said: number
  came: number
  came_low: number
  came_high: number
  league: number
}

export interface Check {
  rounds: number
  looked_at: number
  kinds: Record<string, Seen>
}

export interface Shelf {
  rolls: RollInfo[]
  check: Check
}

export interface TeamInfo {
  id: string
  name: string
  series: number
  last: string
  maps: Record<string, number>
}

export interface Order {
  team: string
  map: string
  cut: string
  since: string
}

export interface Source {
  /** can this source develop new rolls? */
  live: boolean
  shelf(): Promise<Shelf>
  roll(info: RollInfo): Promise<Roll>
  picture(map: string): Promise<ImageBitmap>
  teams(): Promise<TeamInfo[]>
  develop(order: Order, tell: (what: string) => void): Promise<RollInfo>
}

async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(data, 0, 2)
  if (b[0] !== 0x1f || b[1] !== 0x8b) return data
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

const nothing = () => Promise.reject(new Error('The demo has only its own rolls. Run the darkroom on your computer to develop others.'))

function folder(base: string): Source {
  return {
    live: false,
    shelf: async () => (await ask(`${base}/index.json`)).json() as Promise<Shelf>,
    roll: async (i) => decode(await unpack(await (await ask(`${base}/${i.id}.lxr.gz`)).arrayBuffer())),
    picture: async (map) => createImageBitmap(await (await ask(`${base}/${map}.webp`)).blob()),
    teams: nothing,
    develop: nothing,
  }
}

/** Rolls packed into the page itself, see vite.config.ts. */
function inside(): Source | null {
  const read = (id: string) => document.getElementById(id)?.textContent?.trim() ?? null
  const index = read('rolls/index.json')
  if (!index) return null
  const bytes = (id: string) => {
    const text = read(id)
    if (!text) throw new Error(`${id} is missing in this file.`)
    const raw = atob(text)
    const out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out.buffer
  }
  return {
    live: false,
    shelf: async () => JSON.parse(index) as Shelf,
    roll: async (i) => decode(await unpack(bytes(`rolls/${i.id}.lxr.gz`))),
    picture: async (map) => createImageBitmap(new Blob([bytes(`rolls/${map}.webp`)], { type: 'image/webp' })),
    teams: nothing,
    develop: nothing,
  }
}

function server(base: string): Source {
  return {
    live: true,
    shelf: async () => (await ask(`${base}/shelf`)).json() as Promise<Shelf>,
    roll: async (i) => decode(await unpack(await (await ask(`${base}/rolls/${encodeURIComponent(i.id)}`)).arrayBuffer())),
    picture: async (map) => createImageBitmap(await (await ask(`${base}/floors/${encodeURIComponent(map)}`)).blob()),
    teams: async () => (await ask(`${base}/teams`)).json() as Promise<TeamInfo[]>,
    develop: async (order, tell) => {
      const r = await ask(`${base}/rolls`, json('POST', order))
      const { job } = (await r.json()) as { job: string }
      for (;;) {
        const s = (await (await ask(`${base}/jobs/${job}`)).json()) as { state: string; tell: string; roll?: RollInfo; error?: string }
        if (s.state === 'done' && s.roll) return s.roll
        if (s.state === 'failed') throw new Error(s.error ?? 'The roll could not be developed.')
        tell(s.tell)
        await new Promise((ok) => setTimeout(ok, 250))
      }
    },
  }
}

export async function source(): Promise<Source> {
  const packed = inside()
  if (packed) return packed
  try {
    const r = await fetch('api/shelf')
    if (r.ok && r.headers.get('content-type')?.includes('json')) return server('api')
  } catch {
    /* no server: the demo */
  }
  return folder('rolls')
}
