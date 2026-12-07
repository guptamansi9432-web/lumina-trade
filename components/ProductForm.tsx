'use client'
import { useActionState, useState } from 'react'
import Link from 'next/link'
import { saveProduct } from '@/app/(app)/stock/actions'
import { PRODUCT_UNITS } from '@/lib/units'
import { generateSku, safeReturn, uniqueSku } from '@/lib/utils'

type P = Record<string, any>
type Category = { id: string; name: string }

export default function ProductForm({ product, categories, existingSkus = [], returnTo }: { product?: P; categories: Category[]; existingSkus?: string[]; returnTo?: string }) {
  const backHref = safeReturn(returnTo, '/stock')
  const [state, action, pending] = useActionState(saveProduct, undefined)
  const [nameVal, setNameVal] = useState(String(product?.name ?? ''))
  const [skuVal, setSkuVal] = useState(String(product?.sku ?? ''))
  const [skuManual, setSkuManual] = useState(Boolean(product))
  const currentUnit = product?.unit ?? 'pcs'
  const hasCustomLegacyUnit = Boolean(currentUnit && !(PRODUCT_UNITS as readonly string[]).includes(currentUnit))
  const [unit, setUnit] = useState(currentUnit)
  const [stockVal, setStockVal] = useState(product ? String(product.current_stock ?? 0) : '')
  const stockChanged = Boolean(product) && stockVal.trim() !== '' && Number(stockVal) !== Number(product?.current_stock ?? 0)

  const f = (name: string, label: string, opts: { type?: string; step?: string; disabled?: boolean } = {}) => (
    <div><label className="label">{label}</label>
      <input name={name} type={opts.type ?? 'text'} step={opts.step} disabled={opts.disabled}
        defaultValue={product?.[name] ?? ''} className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60" /></div>
  )
  return (
    <form action={action} className="card max-w-3xl space-y-4 p-6">
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="returnTo" value={backHref} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Product Name</label>
          <input
            name="name"
            value={nameVal}
            onChange={(e) => {
              const v = e.target.value
              setNameVal(v)
              if (!skuManual) setSkuVal(uniqueSku(generateSku(v), existingSkus))
            }}
            className="input"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="label mb-0">SKU / Product Code</label>
            <button
              type="button"
              onClick={() => {
                setSkuManual(false)
                setSkuVal(uniqueSku(generateSku(nameVal), existingSkus))
              }}
              className="text-xs text-brand hover:underline"
            >
              Auto
            </button>
          </div>
          <input
            name="sku"
            value={skuVal}
            placeholder="Auto-generated from product name"
            onChange={(e) => {
              const v = e.target.value
              setSkuVal(v)
              setSkuManual(v.trim().length > 0)
            }}
            className="input"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="label mb-0">Category</label>
            <Link href="/stock" className="text-xs text-brand hover:underline">+ Manage categories</Link>
          </div>
          <select name="category_id" defaultValue={product?.category_id ?? ''} className="input">
            <option value="">{categories.length ? 'Select category (optional)' : 'Uncategorized — add categories in Stock'}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Unit</label>
          <select name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="input">
            {hasCustomLegacyUnit && (
              <option value={currentUnit}>{currentUnit} (invalid — select a unit)</option>
            )}
            {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        {f('purchase_price', 'Purchase Price', { type: 'number', step: '0.01' })}
        {f('selling_price', 'Selling Price', { type: 'number', step: '0.01' })}
        {!product ? (
          f('opening_stock', 'Opening Stock', { type: 'number', step: '0.001' })
        ) : (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="label mb-0">Current Stock ({unit})</label>
              <span className="text-xs text-slate-500 dark:text-slate-400">Was {Number(product.current_stock ?? 0)} {product.unit}</span>
            </div>
            <input
              name="current_stock"
              type="number"
              step="0.001"
              required
              value={stockVal}
              onChange={(e) => setStockVal(e.target.value)}
              className="input"
            />
          </div>
        )}
        {f('min_stock', 'Minimum Stock Alert', { type: 'number', step: '0.001' })}
      </div>
      {stockChanged && (
        <div>
          <label className="label">Stock Adjustment Reason (optional)</label>
          <input name="stock_reason" placeholder="e.g. Physical count, restock, or damaged units" className="input" />
        </div>
      )}
      <div><label className="label">Description</label>
        <textarea name="description" defaultValue={product?.description ?? ''} className="input" rows={3} /></div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2"><button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save Product'}</button>
        <Link href={backHref} className="btn-outline">Cancel</Link></div>
    </form>
  )
}
