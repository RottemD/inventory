const money = new Intl.NumberFormat('he-IL', {
  style: 'currency',
  currency: 'ILS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export const formatMoney = (n: number) => money.format(n)

export const formatQty = (n: number | null) =>
  n === null ? '' : String(Math.round(n * 1000) / 1000)

export const totalValue = (lines: { qty: number | null; priceAtCount: number }[]) =>
  lines.reduce((sum, l) => sum + (l.qty ?? 0) * l.priceAtCount, 0)

/** עדכון טקסט של שדה מספרי לפי מקש במקלדת */
export function pressKey(draft: string, key: string): string {
  if (key === 'back') return draft.slice(0, -1)
  if (key === 'clear') return ''
  if (key === '.') {
    if (draft.includes('.')) return draft
    return draft === '' ? '0.' : draft + '.'
  }
  if (draft === '0') return key
  return draft.length >= 8 ? draft : draft + key
}

export const parseDraft = (draft: string): number | null =>
  draft === '' ? null : Number(draft)
