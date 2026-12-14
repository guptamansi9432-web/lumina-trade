import { z } from 'zod'
import { PRODUCT_UNITS } from './units'

const price = z.coerce.number().finite().nonnegative().multipleOf(0.01).lt(1e10)
const qty = z.coerce.number().finite().nonnegative().multipleOf(0.001).lt(1e9)
export const barcode = z.string().trim().regex(/^[a-zA-Z0-9_.-]{0,80}$/, 'Use letters, numbers, periods, underscores or hyphens')
export const productRow = z.object({
  name: z.string().trim().min(1).max(160), sku: z.string().trim().min(1).max(80),
  barcode: barcode.default(''), unit: z.enum(PRODUCT_UNITS),
  purchase_price: price, selling_price: price, opening_stock: qty, min_stock: qty,
})
export const columns = productRow.keyof().options
export type ImportRow = z.infer<typeof productRow>
