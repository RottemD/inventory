import { formatMoney, formatQty } from '../lib/num.ts'
import type { CountLine } from '../types.ts'
import type { Field } from './Keypad.tsx'

export function Row(props: {
  line: CountLine
  number: number
  activeField: Field | null
  draft: string
  onEdit: (field: Field) => void
  onStep: (delta: 1 | -1) => void
  onConfirmPrice: () => void
  onMenu: () => void
}) {
  const { line, activeField, draft } = props
  const qtyText = activeField === 'qty' ? draft : formatQty(line.qty)
  const classes = ['row', line.qty !== null && 'counted', activeField && 'active'].filter(Boolean)

  return (
    <div className={classes.join(' ')} data-testid="row">
      <div className="info">
        <div className="name">
          <span className="number">{props.number}</span>
          {line.name}
        </div>
        <div className="meta">
          <span className="unit">{line.unit}</span>
          <span className="previous">
            ספירה קודמת: {line.previousQty === null ? '—' : formatQty(line.previousQty)}
          </span>
        </div>
      </div>

      <div className="qty">
        <button aria-label="הוסף אחד" onClick={() => props.onStep(1)}>+</button>
        <button
          className="qty-field"
          aria-label={`כמות של ${line.name}`}
          onClick={() => props.onEdit('qty')}
        >
          {qtyText || <span className="placeholder">כמות</span>}
        </button>
        <button aria-label="הורד אחד" onClick={() => props.onStep(-1)}>−</button>
      </div>

      <div className={line.priceConfirmed ? 'price confirmed' : 'price'}>
        <span className="price-value">
          {activeField === 'price' && draft ? `₪${draft}` : formatMoney(line.priceAtCount)}
        </span>
        <button
          className="check"
          aria-label="אישור מחיר"
          aria-pressed={line.priceConfirmed}
          onClick={props.onConfirmPrice}
        >
          ✓
        </button>
        <button aria-label="עריכת מחיר" onClick={() => props.onEdit('price')}>✎</button>
      </div>

      <div className="line-total">
        {line.qty === null ? '—' : formatMoney(line.qty * line.priceAtCount)}
      </div>

      <button className="menu" aria-label="עריכת מוצר" onClick={props.onMenu}>⋯</button>
    </div>
  )
}
