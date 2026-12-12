import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Count, CountLine, Product } from '../types.ts'

export interface Meta {
  key: string
  value: number | string
}

export const db = new Dexie('inventory') as Dexie & {
  products: EntityTable<Product, 'id'>
  counts: EntityTable<Count, 'countId'>
  lines: Table<CountLine, [string, string]>
  meta: EntityTable<Meta, 'key'>
}

db.version(1).stores({
  products: 'id, order',
  counts: 'countId, createdAt',
  lines: '[countId+productId], countId',
  meta: 'key',
})
