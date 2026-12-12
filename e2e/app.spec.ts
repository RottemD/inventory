import { readdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { parseWorkbook } from '../src/excel/import.ts'

const file = readdirSync('.').find((f) => f.endsWith('.xlsx'))
test.skip(!file, 'קובץ ה-Excel לא נמצא')

async function importFile(page: Page) {
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'ייבוא מקובץ Excel' }).click()
  await (await chooser).setFiles(file!)
  await expect(page.getByTestId('counted')).toContainText('0 מתוך 600')
}

const key = (page: Page, k: string) => page.locator('.keys').getByRole('button', { name: k, exact: true }).tap()
const rows = (page: Page) => page.getByTestId('row')

test('ספירה רצופה, מחיר, סינון, שמירה וייצוא', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await importFile(page)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

  // ספירה רצופה: כמות -> הבא -> כמות
  await rows(page).first().locator('.qty-field').tap()
  await key(page, '1')
  await key(page, '2')
  await page.getByRole('button', { name: 'הבא' }).tap()
  await expect(page.locator('.keypad-name')).toHaveText('במבה נוגט אסם')
  await key(page, '3')
  await expect(page.getByTestId('counted')).toContainText('2 מתוך 600')
  await expect(page.getByTestId('total')).toContainText('51.90')
  await page.screenshot({ path: `test-results/${info.project.name}-keypad.png` })
  await page.getByRole('button', { name: 'סגור', exact: true }).tap()

  // אין תזכורת גיבוי ביום הראשון
  await expect(page.getByText('כדאי לגבות —')).toHaveCount(0)

  // עריכת מחיר מאשרת אותו
  await rows(page).nth(2).getByRole('button', { name: 'עריכת מחיר' }).tap()
  await key(page, '5')
  await page.getByRole('button', { name: 'אשר מחיר' }).tap()
  await expect(rows(page).nth(2).locator('.price')).toHaveClass(/confirmed/)
  await expect(rows(page).nth(2).locator('.price-value')).toContainText('5.00')

  // - על שדה ריק = נספר 0
  await rows(page).nth(3).getByRole('button', { name: 'הורד אחד' }).tap()
  await page.getByRole('button', { name: 'כמות 0' }).tap()
  await expect(rows(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'הכול' }).tap()

  // גלילה עד הסוף ברשימה הווירטואלית
  await page.locator('.list-scroll').evaluate(async (el) => {
    for (let i = 0; i < 40 && el.scrollTop + el.clientHeight < el.scrollHeight - 2; i++) {
      el.scrollTop = el.scrollHeight
      await new Promise((r) => setTimeout(r, 50))
    }
  })
  await expect(rows(page).last()).toContainText('600')
  await expect(rows(page).last()).toContainText('2 ק"ג')
  expect(await rows(page).count()).toBeLessThan(40)

  // אין גלילה אופקית
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

  // הנתונים נשארים אחרי רענון
  await page.reload()
  await expect(page.getByTestId('counted')).toContainText('3 מתוך 600')

  await page.getByRole('searchbox').fill('ציפס')
  await expect(rows(page).first()).toContainText("צ'יפס")
  await page.getByRole('searchbox').fill('')
  await page.screenshot({ path: `test-results/${info.project.name}-list.png` })

  // ייצוא
  await page.getByRole('button', { name: '📤 Excel' }).tap()
  await expect(page.getByText('597 מוצרים עוד לא נספרו')).toBeVisible()
  await page.getByRole('button', { name: 'המשך בכל זאת' }).tap()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '⬇️ הורד' }).tap()
  const download = await downloading
  const { readFileSync } = await import('node:fs')
  const exported = await parseWorkbook(readFileSync((await download.path())!))
  expect(exported).toHaveLength(600)
  expect(exported.slice(0, 4).map((r) => r.qty)).toEqual([12, 3, 0, 0])
  expect(exported[2].price).toBe(5)
  expect(errors).toEqual([])
})

test('הוספה, עריכה, מחיקה, שחזור וספירה חדשה', async ({ page }, info) => {
  await importFile(page)

  await rows(page).first().getByRole('button', { name: 'עריכת מוצר' }).tap()
  await page.getByRole('button', { name: 'הוסף מוצר חדש אחרי זה' }).tap()
  await page.getByLabel('שם מוצר').fill('מוצר בדיקה')
  await page.getByLabel('יחידת מידה').selectOption('__new__')
  await page.getByLabel('שם היחידה החדשה').fill('מגש')
  await page.getByLabel('מחיר (₪)').fill('12.5')
  await page.screenshot({ path: `test-results/${info.project.name}-dialog.png` })
  await page.getByRole('button', { name: 'הוסף מוצר', exact: true }).tap()
  await expect(rows(page).nth(1)).toContainText('מוצר בדיקה')
  await expect(rows(page).nth(1)).toContainText('מגש')

  await rows(page).nth(1).getByRole('button', { name: 'עריכת מוצר' }).tap()
  await page.getByRole('button', { name: 'מחק מוצר' }).tap()
  await page.getByRole('button', { name: 'מחק', exact: true }).tap()
  await expect(rows(page).nth(1)).not.toContainText('מוצר בדיקה')

  await page.getByRole('button', { name: 'הגדרות' }).tap()
  await page.getByRole('button', { name: 'שחזר', exact: true }).tap()
  await expect(rows(page).nth(1)).toContainText('מוצר בדיקה')

  await page.getByRole('button', { name: 'פתח ספירה חדשה' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'פתח ספירה חדשה' }).last().tap()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(String(new Date().getFullYear() + 1))
})
