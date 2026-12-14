// PostgreSQL stores quantity in thousandths and unit prices in cents.
// Round the sum once, matching the document functions.
export function invoiceSubtotal(rows: { qty: string; price: string }[]) {
  const units = rows.reduce((sum, row) =>
    sum + Math.round(Number(row.qty) * 1000) * Math.round(Number(row.price) * 100), 0)
  return Math.round(units / 1000) / 100
}

export const cents = (amount: number) => Math.round(amount * 100) / 100

export function invoiceTotals(options: {
  rows: { qty: string; price: string }[]
  discount: string
  taxEnabled: boolean
  taxRate: number
  taxOverride?: number
  initial?: { subtotal: number; discount: number; tax: number }
  charges?: string
  availableAdvance: number
  useAdvance: string
  addAdvance: string
  customer: boolean
  status: string
  partial: string
}) {
  const { initial, rows, taxEnabled, taxRate, status } = options
  const subtotal = invoiceSubtotal(rows)
  const disc = Math.min(Math.max(Number(options.discount) || 0, 0), subtotal)
  const keepTax = initial && subtotal === initial.subtotal && disc === initial.discount
  const tax = options.taxOverride ?? (keepTax ? initial.tax : taxEnabled ? Math.round(cents(subtotal - disc) * taxRate) / 100 : 0)
  const total = cents(subtotal - disc + tax + (Number(options.charges) || 0))
  const maxUseAdvance = Math.min(options.availableAdvance, total)
  const advUsed = Math.min(Math.max(Number(options.useAdvance) || 0, 0), maxUseAdvance)
  const advAdded = options.customer ? Math.max(Number(options.addAdvance) || 0, 0) : 0
  const netPayable = cents(Math.max(total - advUsed, 0))
  const paid = status === 'paid' ? netPayable : status === 'unpaid' ? 0 :
    Math.min(Math.max(Number(options.partial) || 0, 0), netPayable)
  const outstanding = cents(netPayable - paid)
  return { subtotal, disc, tax, total, maxUseAdvance, advUsed, advAdded, netPayable, paid, outstanding }
}
