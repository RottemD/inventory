import type { CountLine } from '../types.ts'

export type Field = 'qty' | 'price'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

/** מקלדת מספרים קבועה — במקום המקלדת של האייפד */
export function Keypad(props: {
  line: CountLine
  field: Field
  value: string
  onKey: (key: string) => void
  onNext: () => void
  onPrevious: () => void
  onClose: () => void
}) {
  const price = props.field === 'price'
  return (
    <section className="keypad" aria-label="מקלדת מספרים">
      <div className="keypad-title">
        <span className="keypad-name">{props.line.name}</span>
        <span className="keypad-value">
          {price ? 'מחיר ₪' : props.line.unit}: <b data-testid="keypad-value">{props.value || '—'}</b>
        </span>
      </div>
      <div className="keys" dir="ltr">
        {KEYS.map((k) => (
          <button key={k} aria-label={k === 'back' ? 'מחק ספרה' : k} onClick={() => props.onKey(k)}>
            {k === 'back' ? '⌫' : k}
          </button>
        ))}
      </div>
      <div className="keypad-actions">
        {price ? (
          <>
            <button className="primary next" onClick={props.onNext}>אשר מחיר</button>
            <button onClick={props.onClose}>ביטול</button>
          </>
        ) : (
          <>
            <button className="primary next" onClick={props.onNext}>הבא ⬇</button>
            <button onClick={props.onPrevious}>⬆ הקודם</button>
            <button onClick={() => props.onKey('clear')}>נקה</button>
            <button onClick={props.onClose}>סגור</button>
          </>
        )}
      </div>
    </section>
  )
}
