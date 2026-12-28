/** Talking to the local server, with reasons a person can use when it fails. */

/** The reason in an answer of the server: a sentence, or what is wrong with a field. */
export function reason(text: string): string {
  try {
    const { detail } = JSON.parse(text) as { detail?: string | { msg?: string }[] }
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail))
      return detail
        .map((d) => (d.msg ?? '').replace(/^Value error, /, ''))
        .filter(Boolean)
        .join('. ')
  } catch {
    /* not JSON */
  }
  return ''
}

export async function ask(url: string, init?: RequestInit): Promise<Response> {
  let r: Response
  try {
    r = await fetch(url, init)
  } catch {
    throw new Error('Nothing answers. Is the darkroom still running? Start it with: python -m darkroom serve')
  }
  if (!r.ok) throw new Error(reason(await r.text().catch(() => '')) || `${url} could not be loaded (${r.status}).`)
  return r
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})
