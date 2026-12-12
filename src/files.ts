import { createBackup } from './db/backup.ts'
import { buildWorkbook, sheetName, XLSX_MIME } from './excel/export.ts'
import type { CountLine } from './types.ts'

const today = () => new Date().toLocaleDateString('en-CA')

export async function excelFile(countName: string, lines: CountLine[]) {
  const data = await buildWorkbook(countName, lines)
  return new File([data], `ספירת מלאי ${sheetName(countName)} ${today()}.xlsx`, { type: XLSX_MIME })
}

export async function backupFile() {
  const data = JSON.stringify(await createBackup())
  return new File([data], `גיבוי ספירת מלאי ${today()}.json`, { type: 'application/json' })
}

export const canShare = (file: File) => navigator.canShare?.({ files: [file] }) ?? false

export function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
