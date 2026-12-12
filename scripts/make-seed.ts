/**
 * ממיר את קובץ ה-Excel ל-local/products.seed.json (להרצה מקומית ולבדיקות).
 * הקובץ לא נכנס לבנייה ולא עולה לאינטרנט.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseWorkbook } from '../src/excel/import.ts'

const file = process.argv[2] ?? readdirSync('.').find((f) => f.endsWith('.xlsx'))
if (!file) throw new Error('לא נמצא קובץ xlsx')

const rows = await parseWorkbook(readFileSync(file))
const seed = rows.map((r, i) => ({
  id: `p${String(i + 1).padStart(4, '0')}`,
  name: r.name,
  unit: r.unit,
  price: r.price,
  previousQty: r.qty,
  order: i + 1,
}))

mkdirSync('local', { recursive: true })
writeFileSync('local/products.seed.json', JSON.stringify(seed, null, 1))
console.log(`${seed.length} מוצרים נכתבו ל-local/products.seed.json`)
