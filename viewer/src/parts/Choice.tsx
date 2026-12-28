/** A word in a sentence that can be changed. The real select lies on top of the word, so keyboard and phone work as usual. */
import type { ReactNode } from 'react'

export interface Option {
  id: string
  label: string
  group?: string
}

export function Choice({
  label,
  value,
  options,
  onChange,
  children,
}: {
  label: string
  value: string
  options: Option[]
  onChange: (id: string) => void
  children?: ReactNode
}) {
  const groups = [...new Set(options.map((o) => o.group ?? ''))]
  const chosen = options.find((o) => o.id === value)
  return (
    <span className="choice">
      <span aria-hidden>{children ?? chosen?.label ?? '…'}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map((g) => {
          const list = options
            .filter((o) => (o.group ?? '') === g)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))
          return g ? (
            <optgroup key={g} label={g}>
              {list}
            </optgroup>
          ) : (
            list
          )
        })}
      </select>
    </span>
  )
}
