import { useVirtualizer } from '@tanstack/react-virtual'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cloudState } from '../cloud.ts'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { formatMoney, parseDraft, pressKey, totalValue } from '../lib/num.ts'
import { matches } from '../lib/search.ts'
import { saving, useSaveStatus } from '../saving.ts'
import type { Count, CountLine } from '../types.ts'
import { ExportDialog, type ExportRequest } from './ExportDialog.tsx'
import { Keypad, type Field } from './Keypad.tsx'
import { Confirm, type ConfirmOptions } from './Modal.tsx'
import { ProductDialog, type ProductTarget } from './ProductDialog.tsx'
import { Row } from './Row.tsx'
import { SettingsDialog } from './SettingsDialog.tsx'

const FILTERS = {
  all: { label: 'הכול', test: () => true },
  uncounted: { label: 'לא נספרו', test: (l: CountLine) => l.qty === null },
  counted: { label: 'נספרו', test: (l: CountLine) => l.qty !== null },
  unconfirmed: { label: 'מחיר לא אושר', test: (l: CountLine) => !l.priceConfirmed },
  zero: { label: 'כמות 0', test: (l: CountLine) => l.qty === 0 },
}
type Filter = keyof typeof FILTERS

interface Active {
  id: string
  field: Field
  draft: string
  /** עוד לא הוקלד כלום: המקש הראשון מחליף את הערך הקיים */
  fresh: boolean
}

const DAY = 24 * 60 * 60 * 1000

export function CountScreen({ count, lines }: { count: Count; lines: CountLine[] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [refresh, setRefresh] = useState(0)
  const [active, setActive] = useState<Active | null>(null)
  const [product, setProduct] = useState<ProductTarget | null>(null)
  const [settings, setSettings] = useState(false)
  const [exporting, setExporting] = useState<ExportRequest | null>(null)
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null)
  const [reminderClosed, setReminderClosed] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const saveStatus = useSaveStatus()
  const meta = useLiveQuery(async () => {
    const [change, backup] = await db.meta.bulkGet(['lastChangeAt', 'lastBackupAt'])
    return { change: Number(change?.value ?? 0), backup: Number(backup?.value ?? 0) }
  })

  const cloud = useLiveQuery(cloudState)

  const byId = useMemo(() => new Map(lines.map((l) => [l.productId, l])), [lines])
  const numbers = useMemo(() => new Map(lines.map((l, i) => [l.productId, i + 1])), [lines])

  // הרשימה המסוננת מחושבת רק כשמשנים סינון/חיפוש/מוצרים,
  // כדי ששורה לא תיעלם מתחת לאצבע ברגע שסופרים אותה
  const structure = lines.map((l) => `${l.productId}|${l.name}`).join()
  const visibleIds = useMemo(
    () =>
      lines
        .filter((l) => FILTERS[filter].test(l) && (!query || matches(l.name, query)))
        .map((l) => l.productId),
    [structure, filter, query, refresh], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const visible = visibleIds.flatMap((id) => byId.get(id) ?? [])

  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 96,
    getItemKey: (i) => visible[i].productId,
    overscan: 8,
  })

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [filter, query, refresh])

  const activeIndex = active ? visibleIds.indexOf(active.id) : -1
  useEffect(() => {
    if (activeIndex < 0) return
    // אחרי שהמקלדת נפתחה והרשימה התכווצה
    const frame = requestAnimationFrame(() => virtualizer.scrollToIndex(activeIndex, { align: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [active?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeLine = active ? byId.get(active.id) : undefined
  const open = (id: string, field: Field) => {
    const line = byId.get(id)!
    const draft = field === 'qty' && line.qty !== null ? String(line.qty) : ''
    setActive({ id, field, draft, fresh: true })
  }

  function press(key: string) {
    if (!active) return
    const base = active.fresh && key !== 'back' ? '' : active.draft
    const draft = pressKey(base, key)
    setActive({ ...active, draft, fresh: false })
    // כמות נשמרת בכל הקשה; מחיר רק באישור
    if (active.field === 'qty') void saving(repo.setQty(count.countId, active.id, parseDraft(draft)))
  }

  function move(direction: 1 | -1) {
    const nextId = visibleIds[activeIndex + direction]
    if (activeIndex >= 0 && nextId) open(nextId, 'qty')
    else setActive(null)
  }

  function next() {
    if (!active) return
    if (active.field === 'price') {
      const price = parseDraft(active.draft)
      if (price !== null) void saving(repo.setPrice(count.countId, active.id, price))
      setActive(null)
    } else move(1)
  }

  async function step(line: CountLine, delta: 1 | -1) {
    const qty = await saving(repo.stepQty(count.countId, line.productId, delta))
    setActive((a) =>
      a?.id === line.productId && a.field === 'qty' ? { ...a, draft: String(qty), fresh: true } : a,
    )
  }

  // מקלדת פיזית (אם מחוברת לאייפד)
  const dialogOpen = Boolean(product || settings || exporting || confirm)
  useEffect(() => {
    if (!active || dialogOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      if (/^[0-9.]$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('back')
      else if (e.key === 'Enter') next()
      else if (e.key === 'Escape') setActive(null)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const counted = lines.filter((l) => l.qty !== null).length
  const confirmed = lines.filter((l) => l.priceConfirmed).length
  // תזכורת: יום אחרי הגיבוי האחרון (או אחרי תחילת הספירה), אם יש שינויים שלא גובו
  const needsBackup =
    !reminderClosed &&
    cloud &&
    !cloud.url &&
    counted > 0 &&
    meta &&
    meta.change > meta.backup &&
    Date.now() - (meta.backup || count.createdAt) > DAY

  // אזהרה אם הגיבוי לענן נכשל כבר חצי שעה (או שלא הצליח אף פעם)
  const cloudStuck =
    cloud?.url && cloud.failingSince && (!cloud.okAt || Date.now() - cloud.failingSince > 30 * 60_000)

  return (
    <div className="screen">
      <header className="top">
        <div className="summary">
          <h1>ספירת {count.name}</h1>
          <span data-testid="counted"><b>{counted}</b> מתוך {lines.length} נספרו</span>
          <span><b>{confirmed}</b> מחירים אושרו</span>
          <span className="total">
            סה"כ מלאי <b data-testid="total">{formatMoney(totalValue(lines))}</b>
          </span>
          <span className={`saved ${saveStatus}`} role="status">
            {saveStatus === 'saved' && '✓ נשמר'}
            {saveStatus === 'error' && '⚠️ השמירה נכשלה!'}
          </span>
          {cloud?.url && cloud.okAt > 0 && (
            <span className="cloud" data-testid="cloud">
              ☁️ גובה ב-{new Date(cloud.okAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
        <progress value={counted} max={lines.length || 1} />
        <div className="toolbar">
          <input
            type="search"
            placeholder="🔍 חיפוש מוצר"
            enterKeyHint="search"
            autoCorrect="off"
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            value={query}
            onFocus={() => setActive(null)}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button onClick={() => setProduct({ mode: 'add', afterId: active?.id ?? lines.at(-1)?.productId ?? null })}>
            ➕ מוצר
          </button>
          <button onClick={() => setExporting({ kind: 'excel', name: count.name, lines })}>📤 Excel</button>
          <button onClick={() => setSettings(true)}>⚙️ הגדרות</button>
        </div>
        <nav className="filters">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f)
                setRefresh((r) => r + 1)
                setActive(null)
              }}
            >
              {FILTERS[f].label}
            </button>
          ))}
        </nav>
        {cloudStuck && (
          <div className="reminder">
            <span>⚠️ הגיבוי לענן לא מצליח. בדוק את האינטרנט.</span>
            <button onClick={() => setSettings(true)}>פרטים</button>
          </div>
        )}
        {needsBackup && (
          <div className="reminder">
            <span>💾 כדאי לגבות — יש שינויים שלא גובו.</span>
            <button onClick={() => setExporting({ kind: 'backup' })}>גבה עכשיו</button>
            <button onClick={() => setReminderClosed(true)}>לא עכשיו</button>
          </div>
        )}
      </header>

      <div className={activeLine ? 'body with-keypad' : 'body'}>
        <main className="list-scroll" ref={scroller}>
          {visible.length === 0 && <p className="empty">אין מוצרים להצגה</p>}
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((item) => {
              const line = visible[item.index]
              const isActive = active?.id === line.productId
              return (
                <div
                  key={item.key}
                  data-index={item.index}
                  ref={virtualizer.measureElement}
                  className="virtual-item"
                  style={{ transform: `translateY(${item.start}px)` }}
                >
                  <Row
                    line={line}
                    number={numbers.get(line.productId)!}
                    activeField={isActive ? active.field : null}
                    draft={isActive ? active.draft : ''}
                    onEdit={(field) => open(line.productId, field)}
                    onStep={(delta) => void step(line, delta)}
                    onConfirmPrice={() =>
                      void saving(
                        repo.setPriceConfirmed(count.countId, line.productId, !line.priceConfirmed),
                      )
                    }
                    onMenu={() => {
                      setActive(null)
                      setProduct({ mode: 'edit', productId: line.productId })
                    }}
                  />
                </div>
              )
            })}
          </div>
        </main>
        {active && activeLine && (
          <Keypad
            line={activeLine}
            field={active.field}
            value={active.draft}
            onKey={press}
            onNext={next}
            onPrevious={() => move(-1)}
            onClose={() => setActive(null)}
          />
        )}
      </div>

      {settings && (
        <SettingsDialog
          count={count}
          lines={lines}
          onClose={() => setSettings(false)}
          onExport={setExporting}
          confirm={setConfirm}
        />
      )}
      {product && (
        <ProductDialog
          key={product.mode === 'edit' ? product.productId : 'add'}
          countId={count.countId}
          lines={lines}
          target={product}
          onClose={() => setProduct(null)}
          onAdded={() => {
            setQuery('')
            setFilter('all')
          }}
          onAddAfter={(afterId) => setProduct({ mode: 'add', afterId })}
          confirm={setConfirm}
        />
      )}
      {exporting && <ExportDialog request={exporting} onClose={() => setExporting(null)} />}
      {confirm && <Confirm options={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}
