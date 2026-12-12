import { db } from './db.ts'
import type { Count, CountLine, Product } from '../types.ts'

export interface Backup {
  app: 'inventory-count'
  version: 1
  exportedAt: string
  products: Product[]
  counts: Count[]
  lines: CountLine[]
}

export async function createBackup(): Promise<Backup> {
  return db.transaction('r', [db.products, db.counts, db.lines], async () => ({
    app: 'inventory-count' as const,
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    products: await db.products.toArray(),
    counts: await db.counts.toArray(),
    lines: await db.lines.toArray(),
  }))
}

export function parseBackup(text: string): Backup {
  let data: Partial<Backup>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('הקובץ אינו קובץ גיבוי תקין.')
  }
  if (
    data?.app !== 'inventory-count' ||
    data.version !== 1 ||
    !Array.isArray(data.products) ||
    !Array.isArray(data.counts) ||
    !Array.isArray(data.lines)
  ) {
    throw new Error('הקובץ אינו קובץ גיבוי של האפליקציה.')
  }
  return data as Backup
}

/** מחליף את כל הנתונים באפליקציה בתוכן הגיבוי */
export function restoreBackup(backup: Backup) {
  return db.transaction('rw', [db.products, db.counts, db.lines, db.meta], async () => {
    await Promise.all([db.products.clear(), db.counts.clear(), db.lines.clear()])
    await db.products.bulkAdd(backup.products)
    await db.counts.bulkAdd(backup.counts)
    await db.lines.bulkAdd(backup.lines)
    const now = Date.now()
    await db.meta.bulkPut([
      { key: 'lastChangeAt', value: now },
      { key: 'lastBackupAt', value: now },
    ])
  })
}
