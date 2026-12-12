import type { Cell } from 'exceljs'

export interface ExportLine {
  name: string
  qty: number | null
  unit: string
  priceAtCount: number
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export const sheetName = (name: string) =>
  name.replace(/[*?:\\/[\]]/g, '-').slice(0, 31) || 'ספירה'

/** בונה קובץ באותו מבנה ועיצוב כמו הקובץ המקורי */
export async function buildWorkbook(countName: string, lines: ExportLine[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName(countName), {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    pageSetup: { orientation: 'landscape' },
  })
  ws.columns = [40.43, 8.71, 10.43, 9, 10.57, 8.71, 21.14, 16.29].map((width) => ({ width }))

  const style = (cell: Cell, bold = false, numFmt?: string) => {
    cell.font = { name: 'Tahoma', size: 9, bold }
    cell.alignment = { horizontal: 'center' }
    if (numFmt) cell.numFmt = numFmt
  }

  const headers = ['שם מוצר', 'כמות', 'יחידת מידה', 'מחיר מוצר', ' סה"כ']
  headers.forEach((text, i) => {
    const cell = ws.getCell(1, i + 1)
    cell.value = text
    style(cell, true)
  })

  let total = 0
  lines.forEach((line, i) => {
    const r = i + 2
    const qty = line.qty ?? 0
    const sum = qty * line.priceAtCount
    total += sum
    const values = [
      line.name,
      qty,
      line.unit,
      line.priceAtCount,
      { formula: `(B${r}*D${r})`, result: sum },
    ]
    values.forEach((value, c) => {
      const cell = ws.getCell(r, c + 1)
      cell.value = value
      style(cell, false, c >= 3 ? '0.00' : undefined)
    })
  })

  ws.getCell('G1').value = ' סה"כ ספירת מלאי'
  style(ws.getCell('G1'), true)
  ws.getCell('H1').value = { formula: 'SUM(E:E)', result: total }
  style(ws.getCell('H1'), true, '"₪"\\ #,##0.00')

  wb.addWorksheet('Sheet1', { views: [{ rightToLeft: true }] })
  wb.calcProperties.fullCalcOnLoad = true
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}
