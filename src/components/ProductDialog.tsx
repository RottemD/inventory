import { useState, type FormEvent } from 'react'
import * as repo from '../db/repo.ts'
import { saving } from '../saving.ts'
import type { CountLine } from '../types.ts'
import { Modal, type ConfirmOptions } from './Modal.tsx'
import { ProductPicker } from './ProductPicker.tsx'

const BASE_UNITS = ['יחידות', 'ארגזים', 'פאקט', 'שישיות', 'הערכה', '5 ק"ג', '2 ק"ג']
const NEW_UNIT = '__new__'

export type ProductTarget = { mode: 'edit'; productId: string } | { mode: 'add'; afterId: string | null }

export function ProductDialog(props: {
  countId: string
  lines: CountLine[]
  target: ProductTarget
  onClose: () => void
  onAdded: (id: string) => void
  onAddAfter: (id: string) => void
  confirm: (o: ConfirmOptions) => void
}) {
  const { countId, lines, target, onClose } = props
  const line = target.mode === 'edit' ? lines.find((l) => l.productId === target.productId) : undefined
  const [name, setName] = useState(line?.name ?? '')
  const [unit, setUnit] = useState(line?.unit ?? 'יחידות')
  const [newUnit, setNewUnit] = useState('')
  const [price, setPrice] = useState(line ? String(line.priceAtCount) : '')
  const [afterId, setAfterId] = useState(target.mode === 'add' ? target.afterId : null)
  const [error, setError] = useState('')

  if (target.mode === 'edit' && !line) return null

  const units = [...new Set([...BASE_UNITS, ...lines.map((l) => l.unit).filter(Boolean)])]

  async function save(e: FormEvent) {
    e.preventDefault()
    const finalUnit = (unit === NEW_UNIT ? newUnit : unit).trim()
    const finalPrice = Number(price.replace(',', '.'))
    if (!name.trim()) return setError('חסר שם מוצר')
    if (!finalUnit) return setError('חסרה יחידת מידה')
    if (price.trim() === '' || !Number.isFinite(finalPrice) || finalPrice < 0) {
      return setError('המחיר אינו מספר תקין')
    }
    // שם שלא נגעו בו נשמר בדיוק כמו בקובץ
    const fields = {
      name: line && name === line.name ? line.name : name.trim(),
      unit: finalUnit,
      price: finalPrice,
    }
    if (line) await saving(repo.updateProduct(countId, line.productId, fields))
    else props.onAdded(await saving(repo.addProduct(countId, fields, afterId)))
    onClose()
  }

  const previousId = () => {
    const i = lines.findIndex((l) => l.productId === line!.productId)
    return lines[i - 1]?.productId ?? null
  }

  return (
    <Modal title={line ? 'עריכת מוצר' : 'מוצר חדש'} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          שם מוצר
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!line} />
        </label>
        <label>
          יחידת מידה
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {units.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
            <option value={NEW_UNIT}>➕ יחידה חדשה…</option>
          </select>
        </label>
        {unit === NEW_UNIT && (
          <label>
            שם היחידה החדשה
            <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} />
          </label>
        )}
        <label>
          מחיר (₪)
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        {!line && (
          <div className="field">
            מקום ברשימה
            <ProductPicker lines={lines} value={afterId} onChange={setAfterId} />
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="submit" className="primary">{line ? 'שמור שינויים' : 'הוסף מוצר'}</button>
          <button type="button" onClick={onClose}>ביטול</button>
        </div>
      </form>

      {line && (
        <section>
          <h3>מקום ברשימה</h3>
          <div className="actions">
            <button onClick={() => saving(repo.stepProduct(countId, line.productId, -1))}>
              ▲ הזז למעלה
            </button>
            <button onClick={() => saving(repo.stepProduct(countId, line.productId, 1))}>
              ▼ הזז למטה
            </button>
          </div>
          <div className="field">
            העבר למקום אחר
            <ProductPicker
              lines={lines.filter((l) => l.productId !== line.productId)}
              value={previousId()}
              onChange={(id) => saving(repo.moveProduct(countId, line.productId, id))}
            />
          </div>
          <div className="actions">
            <button onClick={() => props.onAddAfter(line.productId)}>➕ הוסף מוצר חדש אחרי זה</button>
            <button
              className="danger"
              onClick={() =>
                props.confirm({
                  title: 'מחיקת מוצר',
                  message: `למחוק את "${line.name.trim()}"? אפשר לשחזר אחר כך במסך ההגדרות.`,
                  ok: 'מחק',
                  danger: true,
                  action: async () => {
                    onClose()
                    await saving(repo.setActive(countId, line.productId, false))
                  },
                })
              }
            >
              🗑 מחק מוצר
            </button>
          </div>
        </section>
      )}
    </Modal>
  )
}
