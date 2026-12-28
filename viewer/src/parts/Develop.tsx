/** Ordering a new roll from the local darkroom. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { nice } from '../picks'
import type { TeamInfo } from '../sources'
import { now, open, set } from '../store'

export function Develop({ onClose }: { onClose: () => void }) {
  const [teams, setTeams] = useState<TeamInfo[] | null>(null)
  const [team, setTeam] = useState('')
  const [map, setMap] = useState('')
  const [cut, setCut] = useState('')
  const [since, setSince] = useState('2026-01-01')
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    now()
      .source!.teams()
      .then(setTeams, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)))
  }, [])
  const chosen = useMemo(() => teams?.find((t) => t.name.toLowerCase() === team.trim().toLowerCase()), [teams, team])
  const maps = chosen ? Object.entries(chosen.maps).sort((a, b) => b[1] - a[1]) : []
  const missing = !team.trim()
    ? 'Choose a team.'
    : teams && !chosen
      ? 'No team has this name. Take one from the list.'
      : !map
        ? 'Choose a map.'
        : cut && since && cut <= since
          ? 'The match has to be after the first day.'
          : ''

  const order = async (e: React.FormEvent) => {
    e.preventDefault()
    if (missing || !chosen) return setProblem(missing)
    setProblem('')
    setBusy('Waiting for the darkroom')
    try {
      const info = await now().source!.develop({ team: chosen.id, map, cut, since }, setBusy)
      set((s) => ({ rolls: [info, ...s.rolls.filter((r) => r.id !== info.id)] }))
      await open(info)
      onClose()
    } catch (x) {
      setProblem(x instanceof Error ? x.message : String(x))
      setBusy('')
    }
  }
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={onClose}>
      <form onSubmit={order}>
        <h2>Develop another roll</h2>
        <label>
          Team
          <input
            list="teams"
            value={team}
            onChange={(e) => (setTeam(e.target.value), setMap(''))}
            placeholder={teams ? `One of ${teams.length} teams` : 'Loading the teams…'}
            disabled={!teams || !!busy}
            autoFocus
          />
          <datalist id="teams">
            {teams?.map((t) => (
              <option key={t.id} value={t.name}>{`${t.series} matches`}</option>
            ))}
          </datalist>
        </label>
        <label>
          Map
          <select value={map} onChange={(e) => setMap(e.target.value)} disabled={!chosen || !!busy}>
            <option value="">{chosen ? 'Choose a map' : 'Choose a team first'}</option>
            {maps.map(([m, n]) => (
              <option key={m} value={m}>
                {nice(m)} ({n} {n === 1 ? 'match' : 'matches'})
              </option>
            ))}
          </select>
        </label>
        <div className="two">
          <label>
            Rounds since
            <input type="date" value={since} onChange={(e) => setSince(e.target.value)} disabled={!!busy} />
          </label>
          <label>
            Prepare for the match on
            <input type="date" value={cut} onChange={(e) => setCut(e.target.value)} disabled={!!busy} />
          </label>
        </div>
        <p className="quiet">Without a day, every round is used. With a day, the match itself is kept back to check the habits.</p>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="main" disabled={!!busy}>
            {busy ? `${busy}…` : 'Develop'}
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </form>
    </dialog>
  )
}
