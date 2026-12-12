import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import * as cloud from '../cloud.ts'
import { restoreBackup, type Backup } from '../db/backup.ts'
import { saving } from '../saving.ts'
import type { ConfirmOptions } from './Modal.tsx'

export function CloudSection(props: {
  /** בלי confirm (מסך הפתיחה, אין נתונים) השחזור מתבצע מיד */
  confirm?: (o: ConfirmOptions) => void
  onRestored?: () => void
}) {
  const state = useLiveQuery(cloud.cloudState)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [backups, setBackups] = useState<cloud.CloudBackup[]>()

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const connect = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await cloud.connect(url)
      setUrl('')
      await cloud.syncNow(true)
    })
  }

  const restore = async (backup: Backup) => {
    await saving(restoreBackup(backup))
    props.onRestored?.()
  }

  const choose = (id: string) =>
    run(async () => {
      const backup = await cloud.downloadBackup(id)
      if (!props.confirm) return restore(backup)
      props.confirm({
        title: 'שחזור מהענן',
        message: `הגיבוי מתאריך ${new Date(backup.exportedAt).toLocaleString('he-IL')}. כל הנתונים שבאפליקציה כרגע יוחלפו.`,
        ok: 'כן, שחזר',
        danger: true,
        action: () => restore(backup),
      })
    })

  if (!state) return null

  if (!state.url) {
    return (
      <form onSubmit={connect}>
        <label>
          כתובת הגיבוי ב-Google
          <input
            type="url"
            dir="ltr"
            placeholder="https://script.google.com/…/exec"
            autoCorrect="off"
            autoCapitalize="none"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy || !url.trim()}>
          {busy ? 'מתחבר…' : '☁️ חבר גיבוי אוטומטי'}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    )
  }

  return (
    <>
      <p className={state.failingSince ? 'error' : 'muted'}>
        {state.failingSince
          ? '⚠️ הגיבוי האחרון לענן נכשל. ינסה שוב אוטומטית.'
          : state.okAt
            ? `☁️ מגבה אוטומטית. גיבוי אחרון: ${new Date(state.okAt).toLocaleString('he-IL')}`
            : '☁️ הגיבוי מחובר.'}
      </p>
      <div className="actions">
        <button disabled={busy} onClick={() => run(() => cloud.syncNow(true))}>גבה לענן עכשיו</button>
        <button disabled={busy} onClick={() => run(async () => setBackups(await cloud.listBackups()))}>
          שחזר מהענן
        </button>
        <button
          onClick={() => {
            setBackups(undefined)
            void cloud.disconnect()
          }}
        >
          נתק
        </button>
      </div>
      {busy && <p>רגע…</p>}
      {error && <p className="error">לא הצלחתי להגיע לענן. נסה שוב.</p>}
      {backups && (
        <ul className="list">
          {backups.length === 0 && <li>אין עדיין גיבויים בענן.</li>}
          {backups.map((b) => (
            <li key={b.id}>
              <span>
                {new Date(b.updated).toLocaleString('he-IL')} <small>({b.counted} נספרו)</small>
              </span>
              <button disabled={busy} onClick={() => choose(b.id)}>שחזר</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
