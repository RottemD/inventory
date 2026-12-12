export interface Product {
  id: string
  name: string
  unit: string
  price: number
  previousQty: number | null
  order: number
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface Count {
  countId: string
  name: string
  createdAt: number
  status: 'open' | 'closed'
}

/**
 * שורה בספירה. שומרת עותק של שם/יחידה/סדר, כדי ששינוי במוצר
 * לא ישנה בדיעבד ספירות שכבר נסגרו.
 */
export interface CountLine {
  countId: string
  productId: string
  /** null = עוד לא נספר */
  qty: number | null
  priceConfirmed: boolean
  priceAtCount: number
  previousQty: number | null
  name: string
  unit: string
  order: number
  removed: boolean
  updatedAt: number
}

export interface ImportedRow {
  name: string
  unit: string
  price: number
  qty: number | null
}
