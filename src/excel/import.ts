import type { CellValue } from 'exceljs'
import type { ImportedRow } from '../types.ts'

function cellToPlain(v: CellValue): string | number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' || typeof v === 'number') return v
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('')
    if ('result' in v) return cellToPlain(v.result as CellValue)
    if ('text' in v) return String(v.text)
  }
  return String(v)
}

function toNumber(v: string | number | null, where: string): number | null {
  if (v === null || (typeof v === 'string' && v.trim() === '')) return null
  const n = typeof v === 'number' ? v : Number(v.trim().replace(',', '.'))
  if (!Number.isFinite(n)) throw new Error(`בתא ${where} יש ערך שאינו מספר: "${v}"`)
  return n
}

export async function parseWorkbook(data: ArrayBuffer | Uint8Array): Promise<ImportedRow[]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(data as ArrayBuffer)
  } catch {
    throw new Error('לא הצלחתי לקרוא את הקובץ. ודא שזה קובץ Excel מסוג xlsx.')
  }

  const header = (s: CellValue) => String(cellToPlain(s) ?? '').trim()
  const sheet = wb.worksheets.find(
    (ws) => header(ws.getCell('A1').value) === 'שם מוצר' && header(ws.getCell('B1').value) === 'כמות',
  )
  if (!sheet) throw new Error('לא מצאתי גיליון עם הכותרות "שם מוצר" ו"כמות" בשורה הראשונה.')

  const rows: ImportedRow[] = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const name = String(cellToPlain(row.getCell(1).value) ?? '')
    if (name.trim() === '') return
    rows.push({
      name,
      qty: toNumber(cellToPlain(row.getCell(2).value), `B${rowNumber}`),
      unit: String(cellToPlain(row.getCell(3).value) ?? '').trim(),
      price: toNumber(cellToPlain(row.getCell(4).value), `D${rowNumber}`) ?? 0,
    })
  })
  if (rows.length === 0) throw new Error('לא מצאתי מוצרים בקובץ.')
  return rows
}
