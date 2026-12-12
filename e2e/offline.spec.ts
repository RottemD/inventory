import { expect, test } from '@playwright/test'

test('האפליקציה נטענת ועובדת בלי אינטרנט', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'ייבוא מקובץ Excel' })).toBeVisible()

  // גם ספריית ה-Excel זמינה אופליין
  const ok = await page.evaluate(async () => {
    const keys = await caches.keys()
    const urls = (await Promise.all(keys.map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat()
    return urls.some((u) => u.includes('exceljs'))
  })
  expect(ok).toBe(true)
})
