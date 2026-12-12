import 'fake-indexeddb/auto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db.ts'
import * as repo from '../src/db/repo.ts'
import { createBackup, parseBackup, restoreBackup } from '../src/db/backup.ts'
import { buildWorkbook } from '../src/excel/export.ts'
import { parseWorkbook } from '../src/excel/import.ts'
import { pressKey, totalValue } from '../src/lib/num.ts'
import { matches } from '../src/lib/search.ts'
import type { ImportedRow } from '../src/types.ts'

const sample: ImportedRow[] = [
  { name: "צ'יפס", unit: 'יחידות', price: 3.5, qty: 4 },
  { name: 'פחמים', unit: '5 ק"ג', price: 26, qty: 1 },
  { name: 'פחמים', unit: '2 ק"ג', price: 9.9, qty: 2 },
  { name: ' יין אדום ', unit: 'ארגזים', price: 18.397, qty: 10.9 },
]

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const openLines = async () => repo.getLines((await repo.getOpenCount())!.countId)

async function load(buffer: ArrayBuffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  return wb
}

describe('ייצוא', () => {
  it('מבנה, נוסחאות, פורמט ו-RTL כמו בקובץ המקורי', async () => {
    const count = await repo.importRows(sample, '2026')
    let lines = await openLines()
    await repo.setQty(count.countId, lines[0].productId, 2)
    lines = await openLines()
    const wb = await load(await buildWorkbook(count.name, lines))
    const ws = wb.worksheets[0]

    expect(ws.name).toBe('2026')
    expect(ws.views[0].rightToLeft).toBe(true)
    expect([1, 2, 3, 4, 5].map((c) => ws.getCell(1, c).value)).toEqual([
      'שם מוצר', 'כמות', 'יחידת מידה', 'מחיר מוצר', ' סה"כ',
    ])
    expect(ws.getCell('G1').value).toBe(' סה"כ ספירת מלאי')
    expect(ws.getCell('H1').value).toMatchObject({ formula: 'SUM(E:E)', result: 7 })
    expect(ws.getCell('E2').value).toMatchObject({ formula: '(B2*D2)', result: 7 })
    expect(ws.getCell('E5').formula).toBe('(B5*D5)')
    expect(ws.getCell('D2').numFmt).toBe('0.00')
    expect(ws.getCell('E2').numFmt).toBe('0.00')
    // לא נספר = 0
    expect(ws.getCell('B3').value).toBe(0)
  })

  it('round-trip: ייבוא, הזנת כמויות, ייצוא וייבוא מחדש', async () => {
    const count = await repo.importRows(sample, '2026')
    const entered = [7, 0, 2.5, null]
    for (const [i, l] of (await openLines()).entries()) {
      await repo.setQty(count.countId, l.productId, entered[i])
    }
    const lines = await openLines()
    const again = await parseWorkbook(await buildWorkbook('2026', lines))
    expect(again).toEqual(sample.map((r, i) => ({ ...r, qty: entered[i] ?? 0 })))
  })
})

describe('מוצרים וספירות', () => {
  it('הוספה, הזזה, מחיקה ושחזור שומרים על הסדר', async () => {
    const { countId } = await repo.importRows(sample, '2026')
    const names = async () => (await openLines()).map((l) => `${l.name}|${l.unit}`)
    const [first, second] = await openLines()

    const added = await repo.addProduct(countId, { name: 'חדש', unit: 'פאקט', price: 1 }, first.productId)
    expect((await openLines()).map((l) => l.name)[1]).toBe('חדש')

    await repo.stepProduct(countId, added, 1)
    expect((await openLines())[2].productId).toBe(added)
    await repo.stepProduct(countId, added, -1)
    await repo.stepProduct(countId, added, -1)
    expect((await openLines())[0].productId).toBe(added)
    await repo.moveProduct(countId, added, second.productId)
    expect((await openLines())[2].productId).toBe(added)

    const before = await names()
    await repo.setActive(countId, added, false)
    expect(await openLines()).toHaveLength(4)
    await repo.setActive(countId, added, true)
    expect(await names()).toEqual(before)
  })

  it('שינוי מחיר מאשר אותו ונשמר במוצר', async () => {
    const { countId } = await repo.importRows(sample, '2026')
    const [line] = await openLines()
    await repo.setPrice(countId, line.productId, 4.2)
    expect((await openLines())[0]).toMatchObject({ priceAtCount: 4.2, priceConfirmed: true })
    expect((await db.products.get(line.productId))!.price).toBe(4.2)
  })

  it('ספירה חדשה: הכמויות הופכות לספירה קודמת, והספירה הישנה לא משתנה', async () => {
    const old = await repo.importRows(sample, '2026')
    const [line] = await openLines()
    await repo.setQty(old.countId, line.productId, 12)
    await repo.setPrice(old.countId, line.productId, 5)

    const next = await repo.openNewCount('2027')
    const [copied] = await openLines()
    expect(copied).toMatchObject({ qty: null, previousQty: 12, priceAtCount: 5, priceConfirmed: false })

    await repo.updateProduct(next.countId, line.productId, { name: 'שם אחר', unit: 'יחידות', price: 6 })
    expect((await repo.getLines(old.countId))[0]).toMatchObject({ name: "צ'יפס", priceAtCount: 5, qty: 12 })

    // תיקון בספירה ישנה לא דורס את המחיר העדכני
    await repo.reopenCount(old.countId)
    await repo.setPrice(old.countId, line.productId, 1)
    expect((await db.products.get(line.productId))!.price).toBe(6)
  })

  it('לחיצות +/- מקבילות לא הולכות לאיבוד, ולא יורדים מתחת ל-0', async () => {
    const { countId } = await repo.importRows(sample, '2026')
    const [a, b] = await openLines()
    await Promise.all([1, 2, 3].map(() => repo.stepQty(countId, a.productId, 1)))
    await repo.stepQty(countId, b.productId, -1)
    expect((await openLines()).slice(0, 2).map((l) => l.qty)).toEqual([3, 0])
  })

  it('גיבוי ושחזור מלאים', async () => {
    await repo.importRows(sample, '2026')
    await repo.openNewCount('2027')
    const backup = await createBackup()
    await db.delete()
    await db.open()
    await restoreBackup(parseBackup(JSON.stringify(backup)))
    const restored = await createBackup()
    expect({ ...restored, exportedAt: '' }).toEqual({ ...backup, exportedAt: '' })
    expect(() => parseBackup('{"a":1}')).toThrow()
  })
})

describe('עזרים', () => {
  it('חיפוש חלקי בלי תלות בגרש ומרכאות', () => {
    expect(matches("צ'יפס תפוצ'יפס", 'ציפס')).toBe(true)
    expect(matches('פחמים 5 ק"ג', 'קג פחמ')).toBe(true)
    expect(matches('צ׳יפס', "צ'יפ")).toBe(true)
    expect(matches('במבה', 'ביסלי')).toBe(false)
  })

  it('מקלדת המספרים', () => {
    expect(pressKey('', '.')).toBe('0.')
    expect(pressKey('1.5', '.')).toBe('1.5')
    expect(pressKey('0', '7')).toBe('7')
    expect(pressKey('12', 'back')).toBe('1')
  })
})

// הקובץ האמיתי לא נמצא ב-git, ולכן הבדיקות האלה רצות רק במחשב שיש בו אותו
const realFile = readdirSync('.').find((f) => f.endsWith('.xlsx'))

describe.skipIf(!realFile || !existsSync(realFile))('הקובץ האמיתי', () => {
  const read = () => parseWorkbook(readFileSync(realFile!))

  it('600 מוצרים, כל יחידות המידה, שם כפול וכמות עשרונית', async () => {
    const rows = await read()
    expect(rows).toHaveLength(600)
    const units: Record<string, number> = {}
    for (const r of rows) units[r.unit] = (units[r.unit] ?? 0) + 1
    expect(units).toEqual({
      'יחידות': 505, 'ארגזים': 48, 'פאקט': 40, 'שישיות': 3, 'הערכה': 2, '5 ק"ג': 1, '2 ק"ג': 1,
    })
    expect(rows.filter((r) => r.name === 'פחמים')).toHaveLength(2)
    expect(rows.some((r) => r.qty === 10.9)).toBe(true)
  })

  it('סה"כ שווי המלאי זהה ל-SUM(B*D) בקובץ', async () => {
    const wb = await load(readFileSync(realFile!).buffer as ArrayBuffer)
    const cached = (wb.worksheets[0].getCell('H1').value as ExcelJS.CellFormulaValue).result as number
    const rows = await read()
    const computed = totalValue(rows.map((r) => ({ qty: r.qty, priceAtCount: r.price })))
    expect(computed).toBeCloseTo(cached, 6)
  })

  it('round-trip מלא על כל 600 המוצרים', async () => {
    const rows = await read()
    const count = await repo.importRows(rows, '2026')
    for (const l of await openLines()) await repo.setQty(count.countId, l.productId, l.previousQty)
    const again = await parseWorkbook(await buildWorkbook('2026', await openLines()))
    expect(again).toEqual(rows)
  })
})
