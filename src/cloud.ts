/** גיבוי אוטומטי ל-Google Drive דרך הסקריפט שב-cloud/Code.gs */
import { createBackup, parseBackup, type Backup } from './db/backup.ts'
import { db } from './db/db.ts'
import { getOpenCount } from './db/repo.ts'

export interface CloudBackup {
  id: string
  name: string
  updated: number
  counted: number
}

const MIN_INTERVAL = 60_000

export async function cloudState() {
  const [url, okAt, failingSince] = await db.meta.bulkGet(['cloudUrl', 'cloudOkAt', 'cloudFailingSince'])
  return {
    url: String(url?.value ?? ''),
    okAt: Number(okAt?.value ?? 0),
    failingSince: Number(failingSince?.value ?? 0),
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
  const result = await response.json()
  if (!response.ok || !result.ok) throw new Error(result.error ?? 'cloud error')
  return result as T
}

async function deviceId() {
  const existing = await db.meta.get('deviceId')
  if (existing) return String(existing.value)
  const value = Math.random().toString(36).slice(2, 8)
  await db.meta.put({ key: 'deviceId', value })
  return value
}

let running: Promise<boolean> | null = null
let lastAttempt = 0

async function upload(force: boolean): Promise<boolean> {
  const { url, failingSince } = await cloudState()
  // אפליקציה ריקה לא מגובה
  if (!url || !(await getOpenCount())) return false
  const [change, uploaded] = await db.meta.bulkGet(['lastChangeAt', 'cloudChangeAt'])
  const changedAt = Number(change?.value ?? 0)
  if (!force && changedAt <= Number(uploaded?.value ?? -1)) return false

  lastAttempt = Date.now()
  try {
    const body = JSON.stringify({ ...(await createBackup()), device: await deviceId() })
    // בלי Content-Type מפורש, כדי שהדפדפן לא ישלח בקשת preflight ש-Apps Script לא תומך בה
    await request(url, { method: 'POST', body })
    await db.meta.bulkPut([
      { key: 'cloudChangeAt', value: changedAt },
      { key: 'cloudOkAt', value: Date.now() },
      { key: 'cloudFailingSince', value: 0 },
    ])
    return true
  } catch (error) {
    console.warn('cloud backup failed', error)
    await db.meta.put({ key: 'cloudFailingSince', value: failingSince || Date.now() })
    return false
  }
}

/** force = להעלות גם אם אין שינוי (בדיקת חיבור, "גבה עכשיו") */
export function syncNow(force = false): Promise<boolean> {
  running ??= upload(force).finally(() => (running = null))
  return running
}

/** מגבה כדקה אחרי שינוי, ביציאה מהאפליקציה וכשהאינטרנט חוזר */
export function startAutoBackup() {
  const tick = () => {
    if (Date.now() - lastAttempt >= MIN_INTERVAL) void syncNow()
  }
  const now = () => void syncNow()
  const timer = setInterval(tick, 15_000)
  const onVisibility = () => (document.visibilityState === 'hidden' ? now() : tick())
  window.addEventListener('online', now)
  document.addEventListener('visibilitychange', onVisibility)
  now()
  return () => {
    clearInterval(timer)
    window.removeEventListener('online', now)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

export async function connect(input: string) {
  const url = input.trim()
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) {
    throw new Error('זו לא כתובת תקינה. היא מתחילה ב-https://script.google.com ומסתיימת ב-exec')
  }
  try {
    await request(url)
  } catch {
    throw new Error('לא הצלחתי להתחבר. בדוק את האינטרנט ואת הכתובת.')
  }
  await db.meta.bulkPut([
    { key: 'cloudUrl', value: url },
    { key: 'cloudFailingSince', value: 0 },
  ])
}

export const disconnect = () => db.meta.bulkDelete(['cloudUrl', 'cloudOkAt', 'cloudFailingSince', 'cloudChangeAt'])

export async function listBackups(): Promise<CloudBackup[]> {
  const { url } = await cloudState()
  return (await request<{ backups: CloudBackup[] }>(url)).backups
}

export async function downloadBackup(id: string): Promise<Backup> {
  const { url } = await cloudState()
  const { content } = await request<{ content: string }>(`${url}?id=${encodeURIComponent(id)}`)
  return parseBackup(content)
}
