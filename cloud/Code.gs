/**
 * גיבוי אוטומטי לאפליקציית ספירת המלאי.
 * רץ בחשבון Google של בעל החנות ושומר את הגיבויים בתיקייה ב-Drive.
 * הוראות התקנה: README.md, סעיף "גיבוי אוטומטי".
 *
 * הכתובת של ה-Web App היא הסוד: מי שיש לו אותה יכול לקרוא ולכתוב גיבויים.
 */
const FOLDER_NAME = 'גיבוי ספירת מלאי'
const TIME_ZONE = 'Asia/Jerusalem'

function doPost(e) {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const text = e.postData.contents
    const data = JSON.parse(text)
    if (data.app !== 'inventory-count' || !Array.isArray(data.lines)) {
      return reply({ ok: false, error: 'not a backup' })
    }
    save(text, data)
    return reply({ ok: true })
  } catch (error) {
    return reply({ ok: false, error: String(error) })
  } finally {
    lock.releaseLock()
  }
}

function doGet(e) {
  try {
    const id = e && e.parameter && e.parameter.id
    if (!id) return reply({ ok: true, backups: list() })
    // רק קבצים מתוך תיקיית הגיבוי
    const files = folder().getFiles()
    while (files.hasNext()) {
      const file = files.next()
      if (file.getId() === id) {
        return reply({ ok: true, content: file.getBlob().getDataAsString('UTF-8') })
      }
    }
    return reply({ ok: false, error: 'not found' })
  } catch (error) {
    return reply({ ok: false, error: String(error) })
  }
}

/** קובץ אחד לכל יום ולכל מכשיר */
function save(text, data) {
  const now = new Date()
  const day = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd')
  const device = String(data.device || '').replace(/[^a-z0-9]/gi, '').slice(0, 8)
  const name = day + ' ' + device + '.json'
  const counted = data.lines.filter((l) => l.qty !== null && !l.removed).length

  const target = folder()
  const existing = target.getFilesByName(name)
  if (existing.hasNext()) {
    const file = existing.next()
    // אם הספירה פתאום הרבה יותר ריקה (ייבוא מחדש, שחזור) – שומרים את הקודם בצד
    if (counted >= Number(file.getDescription()) - 20) {
      file.setContent(text)
      file.setDescription(String(counted))
      return
    }
    const time = Utilities.formatDate(now, TIME_ZONE, 'HH-mm-ss')
    file.setName(day + ' ' + time + ' ' + device + ' (קודם).json')
  }
  target.createFile(name, text, 'application/json').setDescription(String(counted))
}

function list() {
  const result = []
  const files = folder().getFiles()
  while (files.hasNext()) {
    const file = files.next()
    result.push({
      id: file.getId(),
      name: file.getName(),
      updated: file.getLastUpdated().getTime(),
      counted: Number(file.getDescription()) || 0,
    })
  }
  return result.sort((a, b) => b.updated - a.updated).slice(0, 30)
}

function folder() {
  const found = DriveApp.getFoldersByName(FOLDER_NAME)
  while (found.hasNext()) {
    const candidate = found.next()
    if (!candidate.isTrashed()) return candidate
  }
  return DriveApp.createFolder(FOLDER_NAME)
}

function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(
    ContentService.MimeType.JSON,
  )
}
