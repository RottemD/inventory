import { useState } from 'react'
import { matches } from '../lib/search.ts'
import type { CountLine } from '../types.ts'

/** בחירת מקום ברשימה: "אחרי מוצר X". null = בתחילת הרשימה */
export function ProductPicker(props: {
  lines: CountLine[]
  value: string | null
  onChange: (id: string | null) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const selected = props.lines.find((l) => l.productId === props.value)

  const pick = (id: string | null) => {
    props.onChange(id)
    setOpen(false)
    setQuery('')
  }

  if (!open) {
    return (
      <button type="button" className="picker-value" onClick={() => setOpen(true)}>
        {selected ? `אחרי: ${selected.name}` : 'בתחילת הרשימה'} ▾
      </button>
    )
  }
  return (
    <div className="picker">
      <input
        type="search"
        placeholder="חפש מוצר…"
        enterKeyHint="search"
        autoCorrect="off"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul>
        {!query && (
          <li>
            <button type="button" onClick={() => pick(null)}>בתחילת הרשימה</button>
          </li>
        )}
        {props.lines
          .filter((l) => !query || matches(l.name, query))
          .slice(0, 40)
          .map((l) => (
            <li key={l.productId}>
              <button type="button" onClick={() => pick(l.productId)}>
                אחרי: {l.name} <small>({l.unit})</small>
              </button>
            </li>
          ))}
      </ul>
    </div>
  )
}
