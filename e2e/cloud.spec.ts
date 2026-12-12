import { expect, test } from '@playwright/test'

// Google עצמו מדומה; הלוגיקה של הסקריפט נבדקת ב-tests/cloud.test.ts
test.use({ serviceWorkers: 'block' })

test('חיבור לגיבוי ושחזור במכשיר חדש', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/test/exec'
  const now = Date.now()
  const backup = {
    app: 'inventory-count',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    products: [{ id: 'a', name: 'במבה', unit: 'יחידות', price: 2, previousQty: 1, order: 1, active: true, createdAt: now, updatedAt: now }],
    counts: [{ countId: 'c', name: '2026', createdAt: now, status: 'open' }],
    lines: [{ countId: 'c', productId: 'a', qty: 5, priceConfirmed: true, priceAtCount: 2, previousQty: 1, name: 'במבה', unit: 'יחידות', order: 1, removed: false, updatedAt: now }],
  }
  const posted: string[] = []
  await page.route(`${url}**`, async (route) => {
    const request = route.request()
    if (request.method() === 'POST') posted.push(request.postData()!)
    const body = request.url().includes('?id=')
      ? { ok: true, content: JSON.stringify(backup) }
      : { ok: true, backups: [{ id: 'f1', name: 'x', updated: now, counted: 1 }] }
    await route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } })
  })

  await page.goto('/')
  await page.getByText('שחזור מגיבוי בענן').tap()
  await page.getByLabel('כתובת הגיבוי ב-Google').fill(url)
  await page.getByRole('button', { name: 'חבר גיבוי אוטומטי' }).tap()
  await page.getByRole('button', { name: 'שחזר מהענן' }).tap()
  await page.getByRole('button', { name: 'שחזר', exact: true }).tap()
  await expect(page.getByTestId('counted')).toContainText('1 מתוך 1')

  await page.getByRole('button', { name: 'הגדרות' }).tap()
  await page.getByRole('button', { name: 'גבה לענן עכשיו' }).tap()
  await expect(page.getByTestId('cloud')).toBeAttached()
  expect(JSON.parse(posted[0]).lines[0].qty).toBe(5)
})
