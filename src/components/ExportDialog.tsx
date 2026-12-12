import { useEffect, useState } from 'react'
import { setMeta } from '../db/repo.ts'
import { backupFile, canShare, download, excelFile } from '../files.ts'
import type { CountLine } from '../types.ts'
import { Modal } from './Modal.tsx'

export type ExportRequest = { kind: 'excel'; name: string; lines: CountLine[] } | { kind: 'backup' }

export function ExportDialog({ request, onClose }: { request: ExportRequest; onClose: () => void }) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const uncounted = request.kind === 'excel' ? request.lines.filter((l) => l.qty === null).length : 0
  const [accepted, setAccepted] = useState(uncounted === 0)

  // הקובץ מוכן מראש: ב-iOS שיתוף חייב לקרות מיד עם הלחיצה
  useEffect(() => {
    const build = request.kind === 'excel' ? excelFile(request.name, request.lines) : backupFile()
    build.then(setFile, () => setError('הכנת הקובץ נכשלה. נסה שוב.'))
  }, [request])

  const finished = () => {
    setDone(true)
    if (request.kind === 'backup') void setMeta('lastBackupAt', Date.now())
  }

  async function share() {
    try {
      await navigator.share({ files: [file!] })
      finished()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('השיתוף לא הצליח. אפשר להוריד את הקובץ במקום.')
    }
  }

  return (
    <Modal title={request.kind === 'excel' ? 'ייצוא ל-Excel' : 'גיבוי כל הנתונים'} onClose={onClose}>
      {!accepted ? (
        <>
          <p className="warning">
            ⚠️ {uncounted} מוצרים עוד לא נספרו. בקובץ הם יופיעו עם כמות 0.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => setAccepted(true)}>המשך בכל זאת</button>
            <button onClick={onClose}>חזור לספירה</button>
          </div>
        </>
      ) : error && !file ? (
        <p className="error">{error}</p>
      ) : !file ? (
        <p>מכין את הקובץ…</p>
      ) : (
        <>
          <p className="filename">{file.name}</p>
          <div className="actions">
            {canShare(file) && (
              <button className="primary" onClick={share}>📤 שתף / שמור בקבצים</button>
            )}
            <button
              onClick={() => {
                download(file)
                finished()
              }}
            >
              ⬇️ הורד
            </button>
          </div>
          {error && <p className="error">{error}</p>}
          {done && <p className="success">✓ בוצע</p>}
        </>
      )}
    </Modal>
  )
}
