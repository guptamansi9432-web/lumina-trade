'use client'
import { useActionState, useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import ProductSelect, { type SelectableProduct } from '@/components/ProductSelect'
import { addOtherStock } from '@/app/(app)/other-stock/actions'
import { money, num } from '@/lib/utils'

export default function OtherStockForm({
  products,
  allocatedByProduct,
}: {
  products: SelectableProduct[]
  allocatedByProduct: Record<string, number>
}) {
  const [state, action, pending] = useActionState(addOtherStock, undefined)
  const [productId, setProductId] = useState('')
  const [owner, setOwner] = useState('')
  const [qty, setQty] = useState('')
  const [rate, setRate] = useState('')
  const [notes, setNotes] = useState('')

  const selected = useMemo(() => products.find((p) => p.id === productId) ?? null, [products, productId])
  const alreadyOther = productId ? Number(allocatedByProduct[productId] ?? 0) : 0
  const maxAddable = selected ? Math.max(Number(selected.current_stock) - alreadyOther, 0) : 0

  useEffect(() => {
    if (state?.message) {
      setProductId('')
      setOwner('')
      setQty('')
      setRate('')
      setNotes('')
    }
  }, [state])

  return (
    <form action={action} className="card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">Add Third-Party / Other Stock Item</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select an item already in Stock Management. Sales deduct from it automatically until it sells out.
          </p>
        </div>
      </div>

      <input type="hidden" name="product_id" value={productId} />

      <div className="grid gap-3 md:grid-cols-12">
        <div className="md:col-span-5">
          <label className="label">Product (from Stock)</label>
          <ProductSelect
            products={products}
            value={productId}
            sale={false}
            onChange={(id) => {
              setProductId(id)
              const p = products.find((x) => x.id === id)
              if (p) setRate(String(p.purchase_price ?? 0))
              else setRate('')
            }}
          />
          {selected && (
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              In Stock: <b>{num(selected.current_stock)} {selected.unit}</b>
              {alreadyOther > 0 ? ` · Already Other: ${num(alreadyOther)} ${selected.unit}` : ''}
              {' · '}
              <span className={maxAddable > 0 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-600 dark:text-red-400 font-medium'}>
                Available to assign: {num(maxAddable)} {selected.unit}
              </span>
            </div>
          )}
        </div>

        <div className="md:col-span-3">
          <label className="label">Owner / Party Name</label>
          <input
            name="owner_name"
            required
            placeholder="e.g. Ramesh / Old Stock"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="input"
          />
        </div>

        <div className="md:col-span-2">
          <label className="label">Qty</label>
          <input
            name="qty"
            type="number"
            step="0.001"
            min="0.001"
            max={selected ? maxAddable : undefined}
            required
            placeholder="0"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="input"
          />
        </div>

        <div className="md:col-span-2">
          <label className="label">Rate / Unit</label>
          <input
            name="rate"
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            className="input"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          name="notes"
          placeholder="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="input w-full sm:max-w-sm"
        />
        <button className="btn w-full sm:w-auto" disabled={pending || !productId || (selected ? maxAddable <= 0 : false)}>
          <Plus size={16} />
          {pending ? 'Adding…' : 'Add to Other Stock'}
        </button>
        {selected && Number(qty) > 0 && Number(rate) >= 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Total value: <b>{money(Number(qty) * Number(rate || 0))}</b>
          </span>
        )}
      </div>

      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      {state?.message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>}
    </form>
  )
}
