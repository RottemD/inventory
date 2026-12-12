import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { parseBackup, restoreBackup } from '../db/backup.ts'
import { db } from '../db/db.ts'
import * as repo from '../db/repo.ts'
import { parseWorkbook } from '../excel/import.ts'
import { saving } from '../saving.ts'
import type { Count, CountLine } from '../types.ts'
import { CloudSection } from './CloudSection.tsx'
import type { ExportRequest } from './ExportDialog.tsx'
import { FileButton } from './FileButton.tsx'
import { Modal, type ConfirmOptions } from './Modal.tsx'

export function SettingsDialog(props: {
  count: Count
  lines: CountLine[]
  onClose: () => void
  onExport: (r: ExportRequest) => void
  confirm: (o: ConfirmOptions) => void
}) {
  const { count, lines, onClose, confirm } = props
  const counts = useLiveQuery(() => db.counts.orderBy('createdAt').reverse().toArray())
  const deleted = useLiveQuery(async () =>
    (await db.products.orderBy('order').toArray()).filter((p) => !p.active),
  )
  const lastBackup = useLiveQuery(() => db.meta.get('lastBackupAt'))
  const [persisted, setPersisted] = useState<boolean>()
  const [newName, setNewName] = useState(() =>
    String(Number(count.name) ? Number(count.name) + 1 : new Date().getFullYear()),
  )

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  const uncounted = lines.filter((l) => l.qty === null).length
  const hasWork = lines.some((l) => l.qty !== null || l.priceConfirmed)

  async function importExcel(file: File) {
    const rows = await parseWorkbook(await file.arrayBuffer())
    confirm({
      title: 'ייבוא מקובץ Excel',
      message:
        `בקובץ ${rows.length} מוצרים. רשימת המוצרים הנוכחית תוחלף` +
        (hasWork ? `, והספירה של ${count.name} שכבר התחלת תימחק` : '') +
        '. הכמויות שבקובץ יוצגו כ"ספירה קודמת".',
      ok: 'כן, ייבא',
      danger: true,
      action: async () => {
        await saving(repo.importRows(rows, count.name))
        onClose()
      },
    })
  }

  async function importBackup(file: File) {
    const backup = parseBackup(await file.text())
    confirm({
      title: 'שחזור מגיבוי',
      message: `הגיבוי מתאריך ${new Date(backup.exportedAt).toLocaleString('he-IL')}. כל הנתונים שבאפליקציה כרגע יוחלפו.`,
      ok: 'כן, שחזר',
      danger: true,
      action: async () => {
        await saving(restoreBackup(backup))
        onClose()
      },
    })
  }

  return (
    <Modal title="הגדרות" onClose={onClose}>
      <section>
        <h3>גיבוי אוטומטי לענן</h3>
        <CloudSection confirm={confirm} onRestored={onClose} />
      </section>

      <section>
        <h3>גיבוי לקובץ</h3>
        <p className="muted">
          {lastBackup
            ? `גיבוי אחרון: ${new Date(Number(lastBackup.value)).toLocaleString('he-IL')}`
            : 'עוד לא בוצע גיבוי.'}
        </p>
        <div className="actions">
          <button className="primary" onClick={() => props.onExport({ kind: 'backup' })}>
            💾 גבה עכשיו
          </button>
          <FileButton label="שחזר מגיבוי" accept=".json,application/json" onFile={importBackup} />
        </div>
      </section>

      <section>
        <h3>ספירות</h3>
        <ul className="list">
          {counts?.map((c) => (
            <li key={c.countId}>
              <span>
                <b>{c.name}</b> {c.status === 'open' ? '(פתוחה)' : '(סגורה)'}
              </span>
              <span className="actions">
                <button
                  onClick={async () =>
                    props.onExport({ kind: 'excel', name: c.name, lines: await repo.getLines(c.countId) })
                  }
                >
                  ייצוא
                </button>
                {c.status === 'closed' && (
                  <button
                    onClick={() =>
                      confirm({
                        title: `פתיחת ספירת ${c.name}`,
                        message: `הספירה של ${c.name} תיפתח לעריכה, והספירה של ${count.name} תיסגר. שום דבר לא נמחק.`,
                        ok: 'פתח',
                        action: () => saving(repo.reopenCount(c.countId)),
                      })
                    }
                  >
                    פתח לעריכה
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        <label>
          שם לספירה חדשה
          <input value={newName} inputMode="numeric" onChange={(e) => setNewName(e.target.value)} />
        </label>
        <button
          disabled={!newName.trim()}
          onClick={() =>
            confirm({
              title: `פתיחת ספירה חדשה: ${newName}`,
              message:
                (uncounted ? `שים לב: ${uncounted} מוצרים בספירת ${count.name} עוד לא נספרו. ` : '') +
                `ספירת ${count.name} תיסגר ותישמר, והכמויות שלה יוצגו כ"ספירה קודמת".`,
              ok: 'פתח ספירה חדשה',
              action: async () => {
                await saving(repo.openNewCount(newName.trim()))
                onClose()
              },
            })
          }
        >
          פתח ספירה חדשה
        </button>
      </section>

      <section>
        <h3>ייבוא מקובץ Excel</h3>
        <div className="actions">
          <FileButton label="📂 ייבוא מקובץ Excel" accept=".xlsx" onFile={importExcel} />
        </div>
      </section>

      <section>
        <h3>מוצרים שנמחקו ({deleted?.length ?? 0})</h3>
        <ul className="list">
          {deleted?.map((p) => (
            <li key={p.id}>
              <span>{p.name} <small>({p.unit})</small></span>
              <button onClick={() => saving(repo.setActive(count.countId, p.id, true))}>שחזר</button>
            </li>
          ))}
        </ul>
      </section>

      <p className="muted">
        הנתונים נשמרים רק במכשיר הזה.{' '}
        {persisted ? 'האחסון מוגן ממחיקה אוטומטית.' : 'כדאי לגבות בקביעות.'}
      </p>
    </Modal>
  )
}
