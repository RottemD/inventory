import { useState } from 'react'
import { parseBackup, restoreBackup } from '../db/backup.ts'
import * as repo from '../db/repo.ts'
import { parseWorkbook } from '../excel/import.ts'
import { saving } from '../saving.ts'
import { CloudSection } from './CloudSection.tsx'
import { FileButton } from './FileButton.tsx'

export function Welcome() {
  const [name, setName] = useState(String(new Date().getFullYear()))
  const countName = () => name.trim() || String(new Date().getFullYear())

  /** בהרצה מקומית בלבד: טוען את נתוני ה-seed. לא קיים באתר שמתפרסם */
  async function loadSeed() {
    const response = await fetch('/local/products.seed.json')
    const seed: { name: string; unit: string; price: number; previousQty: number | null }[] =
      await response.json()
    await saving(
      repo.importRows(
        seed.map((p) => ({ ...p, qty: p.previousQty })),
        countName(),
      ),
    )
  }

  return (
    <main className="welcome">
      <h1>ספירת מלאי</h1>
      <p>כדי להתחיל, טען את קובץ ה-Excel של הספירה הקודמת.</p>
      <label>
        שנת הספירה החדשה
        <input value={name} inputMode="numeric" onChange={(e) => setName(e.target.value)} />
      </label>
      <FileButton
        className="primary big"
        label="📂 ייבוא מקובץ Excel"
        accept=".xlsx"
        onFile={async (file) =>
          saving(repo.importRows(await parseWorkbook(await file.arrayBuffer()), countName()))
        }
      />
      <FileButton
        label="שחזור מקובץ גיבוי"
        accept=".json,application/json"
        onFile={async (file) => saving(restoreBackup(parseBackup(await file.text())))}
      />
      <details>
        <summary>שחזור מגיבוי בענן</summary>
        <CloudSection />
      </details>
      {import.meta.env.DEV && <button onClick={loadSeed}>טען נתוני פיתוח</button>}
    </main>
  )
}
