import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cloudState, connect, downloadBackup, listBackups, syncNow } from '../src/cloud.ts'
import { restoreBackup } from '../src/db/backup.ts'
import { db } from '../src/db/db.ts'
import * as repo from '../src/db/repo.ts'

const URL_OK = 'https://script.google.com/macros/s/test/exec'

/** מריץ את cloud/Code.gs האמיתי מול Drive מדומה */
function fakeGoogle() {
  const files: { id: string; name: string; text: string; description: string; updated: number }[] = []
  let clock = 0
  const iterator = <T>(items: T[]) => {
    let i = 0
    return { hasNext: () => i < items.length, next: () => items[i++] }
  }
  const handle = (f: (typeof files)[number]) => ({
    getId: () => f.id,
    getName: () => f.name,
    setName: (name: string) => void (f.name = name),
    setContent: (text: string) => void ((f.text = text), (f.updated = ++clock)),
    getDescription: () => f.description,
    setDescription: (d: string) => void (f.description = d),
    getLastUpdated: () => new Date(f.updated),
    getBlob: () => ({ getDataAsString: () => f.text }),
  })
  const folder = {
    isTrashed: () => false,
    getFiles: () => iterator(files.map(handle)),
    getFilesByName: (name: string) => iterator(files.filter((f) => f.name === name).map(handle)),
    createFile: (name: string, text: string) => {
      const f = { id: `f${files.length}`, name, text, description: '', updated: ++clock }
      files.push(f)
      return handle(f)
    },
  }
  const script: Record<string, (e: unknown) => { text: string }> = {}
  runInNewContext(readFileSync('cloud/Code.gs', 'utf8'), Object.assign(script, {
    DriveApp: { getFoldersByName: () => iterator([folder]) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (_: Date, __: string, f: string) => (f === 'yyyy-MM-dd' ? '2026-12-12' : '10-00-00') },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ text, setMimeType() { return this } }),
    },
  }))
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const id = new URL(url).searchParams.get('id')
    const out =
      init?.method === 'POST'
        ? script.doPost({ postData: { contents: init.body } })
        : script.doGet({ parameter: id ? { id } : {} })
    return new Response(out.text)
  })
  vi.stubGlobal('fetch', fetch)
  return { files, fetch }
}

const rows = Array.from({ length: 40 }, (_, i) => ({ name: `מוצר ${i}`, unit: 'יחידות', price: 2, qty: 1 }))
const countAll = async (countId: string) => {
  for (const l of await repo.getLines(countId)) await repo.setQty(countId, l.productId, 3)
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('גיבוי לענן', () => {
  it('מעלה רק כשיש שינוי, ואפשר לשחזר', async () => {
    const google = fakeGoogle()
    const { countId } = await repo.importRows(rows, '2026')
    await connect(URL_OK)
    await countAll(countId)

    expect(await syncNow()).toBe(true)
    expect(await syncNow()).toBe(false)
    expect(google.files).toHaveLength(1)

    const [backup] = await listBackups()
    expect(backup.counted).toBe(40)
    await repo.importRows(rows, '2026')
    await restoreBackup(await downloadBackup(backup.id))
    expect((await repo.getLines(countId)).every((l) => l.qty === 3)).toBe(true)
  })

  it('ספירה שהתאפסה לא דורסת את הגיבוי המלא של אותו יום', async () => {
    const google = fakeGoogle()
    const { countId } = await repo.importRows(rows, '2026')
    await connect(URL_OK)
    await countAll(countId)
    await syncNow()
    await repo.importRows(rows, '2026')
    await syncNow()
    expect(google.files.map((f) => f.description).sort()).toEqual(['0', '40'])
  })

  it('כשלון נרשם, והניסיון הבא מצליח', async () => {
    const google = fakeGoogle()
    await repo.importRows(rows, '2026')
    await connect(URL_OK)
    google.fetch.mockRejectedValueOnce(new TypeError('offline'))
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {})
    expect(await syncNow()).toBe(false)
    expect((await cloudState()).failingSince).toBeGreaterThan(0)
    expect(await syncNow()).toBe(true)
    expect((await cloudState()).failingSince).toBe(0)
  })

  it('לא מגבה אפליקציה ריקה, ודוחה כתובת לא תקינה', async () => {
    const google = fakeGoogle()
    await expect(connect('https://example.com/exec')).rejects.toThrow()
    await connect(URL_OK)
    expect(await syncNow(true)).toBe(false)
    expect(google.files).toHaveLength(0)
  })
})
