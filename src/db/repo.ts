import { db } from './db.ts'
import type { Count, CountLine, ImportedRow, Product } from '../types.ts'

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2, 10)

const tables = () => [db.products, db.counts, db.lines, db.meta]

/** כל שינוי עובר כאן: טרנזקציה אחת + רישום זמן השינוי (לתזכורת הגיבוי) */
function write<T>(fn: () => Promise<T>): Promise<T> {
  return db.transaction('rw', tables(), async () => {
    const result = await fn()
    await db.meta.put({ key: 'lastChangeAt', value: Date.now() })
    return result
  })
}

export const setMeta = (key: string, value: number) => db.meta.put({ key, value })

export async function getOpenCount(): Promise<Count | undefined> {
  return (await db.counts.toArray()).find((c) => c.status === 'open')
}

export async function getLines(countId: string): Promise<CountLine[]> {
  const lines = await db.lines.where('countId').equals(countId).toArray()
  return lines.filter((l) => !l.removed).sort((a, b) => a.order - b.order)
}

async function isLatest(countId: string) {
  const latest = await db.counts.orderBy('createdAt').last()
  return latest?.countId === countId
}

const lineFor = (countId: string, p: Product, now: number): CountLine => ({
  countId,
  productId: p.id,
  qty: null,
  priceConfirmed: false,
  priceAtCount: p.price,
  previousQty: p.previousQty,
  name: p.name,
  unit: p.unit,
  order: p.order,
  removed: !p.active,
  updatedAt: now,
})

/**
 * טוען רשימת מוצרים מקובץ. הכמויות שבקובץ הופכות ל"ספירה קודמת".
 * מחליף את רשימת המוצרים ואת הספירה הפתוחה; ספירות סגורות נשארות.
 */
export function importRows(rows: ImportedRow[], countName: string) {
  return write(async () => {
    const now = Date.now()
    const open = await getOpenCount()
    const count: Count = open
      ? { ...open, name: countName }
      : { countId: newId(), name: countName, createdAt: now, status: 'open' }
    const products: Product[] = rows.map((r, i) => ({
      id: newId(),
      name: r.name,
      unit: r.unit,
      price: r.price,
      previousQty: r.qty,
      order: i + 1,
      active: true,
      createdAt: now,
      updatedAt: now,
    }))
    await db.products.clear()
    await db.products.bulkAdd(products)
    await db.lines.where('countId').equals(count.countId).delete()
    await db.counts.put(count)
    await db.lines.bulkAdd(products.map((p) => lineFor(count.countId, p, now)))
    return count
  })
}

const patchLine = (countId: string, productId: string, patch: Partial<CountLine>) =>
  db.lines.update([countId, productId], { ...patch, updatedAt: Date.now() })

export const setQty = (countId: string, productId: string, qty: number | null) =>
  write(() => patchLine(countId, productId, { qty }))

/** +/- : הקריאה והכתיבה באותה טרנזקציה, כדי שלחיצות מהירות לא ילכו לאיבוד */
export function stepQty(countId: string, productId: string, delta: 1 | -1) {
  return write(async () => {
    const line = await db.lines.get([countId, productId])
    const qty = Math.max(0, Math.round(((line?.qty ?? 0) + delta) * 1000) / 1000)
    await patchLine(countId, productId, { qty })
    return qty
  })
}

export const setPriceConfirmed = (countId: string, productId: string, priceConfirmed: boolean) =>
  write(() => patchLine(countId, productId, { priceConfirmed }))

/** שינוי מחיר מאשר אותו, ונשמר גם במוצר לספירות הבאות */
export function setPrice(countId: string, productId: string, price: number) {
  return write(async () => {
    await patchLine(countId, productId, { priceAtCount: price, priceConfirmed: true })
    // תיקון בספירה ישנה לא דורס את המחיר העדכני
    if (await isLatest(countId)) {
      await db.products.update(productId, { price, updatedAt: Date.now() })
    }
  })
}

export interface ProductFields {
  name: string
  unit: string
  price: number
}

/** מסדר מחדש 1..n ומעתיק את הסדר לשורות הספירה */
async function renumber(ordered: Product[], countId: string) {
  const changed = ordered.filter((p, i) => p.order !== i + 1)
  ordered.forEach((p, i) => (p.order = i + 1))
  await db.products.bulkPut(changed)
  for (const p of changed) await db.lines.update([countId, p.id], { order: p.order })
}

const allProducts = () => db.products.orderBy('order').toArray()

/** afterId = null פירושו בתחילת הרשימה */
function insertAfter(list: Product[], item: Product, afterId: string | null) {
  const index = afterId === null ? 0 : list.findIndex((p) => p.id === afterId) + 1
  list.splice(index, 0, item)
}

export function addProduct(countId: string, fields: ProductFields, afterId: string | null) {
  return write(async () => {
    const now = Date.now()
    const list = await allProducts()
    const product: Product = {
      id: newId(),
      ...fields,
      previousQty: null,
      order: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    }
    insertAfter(list, product, afterId)
    await db.products.add(product)
    await db.lines.add(lineFor(countId, product, now))
    await renumber(list, countId)
    return product.id
  })
}

export function updateProduct(countId: string, productId: string, fields: ProductFields) {
  return write(async () => {
    const line = await db.lines.get([countId, productId])
    const priceChanged = line !== undefined && line.priceAtCount !== fields.price
    const latest = await isLatest(countId)
    await db.products.update(productId, {
      name: fields.name,
      unit: fields.unit,
      ...(latest ? { price: fields.price } : {}),
      updatedAt: Date.now(),
    })
    await patchLine(countId, productId, {
      name: fields.name,
      unit: fields.unit,
      priceAtCount: fields.price,
      ...(priceChanged ? { priceConfirmed: true } : {}),
    })
  })
}

export function moveProduct(countId: string, productId: string, afterId: string | null) {
  return write(async () => {
    if (afterId === productId) return
    const list = await allProducts()
    const from = list.findIndex((p) => p.id === productId)
    const [item] = list.splice(from, 1)
    insertAfter(list, item, afterId)
    await renumber(list, countId)
  })
}

/** הזזה צעד אחד, מדלגת על מוצרים מחוקים */
export async function stepProduct(countId: string, productId: string, direction: -1 | 1) {
  const active = (await allProducts()).filter((p) => p.active)
  const i = active.findIndex((p) => p.id === productId)
  const target = i + direction
  if (i < 0 || target < 0 || target >= active.length) return
  const afterId = direction === 1 ? active[target].id : (active[target - 1]?.id ?? null)
  await moveProduct(countId, productId, afterId)
}

export function setActive(countId: string, productId: string, active: boolean) {
  return write(async () => {
    const now = Date.now()
    await db.products.update(productId, { active, updatedAt: now })
    const product = await db.products.get(productId)
    if (!product) return
    const exists = await db.lines.get([countId, productId])
    if (exists) await patchLine(countId, productId, { removed: !active, order: product.order })
    else await db.lines.add(lineFor(countId, product, now))
  })
}

/** סוגר את הספירה הפתוחה ופותח חדשה על בסיס המוצרים והמחירים העדכניים */
export function openNewCount(name: string) {
  return write(async () => {
    const now = Date.now()
    const previous = await db.counts.orderBy('createdAt').last()
    const previousQty = new Map(
      previous ? (await getLines(previous.countId)).map((l) => [l.productId, l.qty]) : [],
    )
    await db.counts.toCollection().modify({ status: 'closed' })
    const count: Count = {
      countId: newId(),
      name,
      createdAt: Math.max(now, (previous?.createdAt ?? 0) + 1),
      status: 'open',
    }
    await db.counts.add(count)
    const products = (await allProducts()).filter((p) => p.active)
    for (const p of products) p.previousQty = previousQty.get(p.id) ?? null
    await db.products.bulkPut(products)
    await db.lines.bulkAdd(products.map((p) => lineFor(count.countId, p, now)))
    return count
  })
}

/** פתיחה מחדש של ספירה סגורה לתיקונים */
export function reopenCount(countId: string) {
  return write(async () => {
    const now = Date.now()
    await db.counts.toCollection().modify({ status: 'closed' })
    await db.counts.update(countId, { status: 'open' })
    // מוצרים שנמחקו מהרשימה (למשל בייבוא חדש) משוחזרים מתוך שורות הספירה
    for (const l of await getLines(countId)) {
      if (await db.products.get(l.productId)) continue
      await db.products.add({
        id: l.productId,
        name: l.name,
        unit: l.unit,
        price: l.priceAtCount,
        previousQty: l.previousQty,
        order: l.order,
        active: false,
        createdAt: now,
        updatedAt: now,
      })
    }
  })
}
