'use client'
import { useActionState, useMemo, useState } from 'react'
import ProductPhoto from './ProductPhoto'
import Link from 'next/link'
import { saveProduct } from '@/app/(app)/stock/actions'
import { PRODUCT_UNITS } from '@/lib/units'
import { generateSku, money, num, safeReturn, uniqueSku } from '@/lib/utils'

type P = Record<string, any>
type Category = { id: string; name: string }
export type ExistingProduct = {
  id: string
  name: string
  sku: string
  current_stock: number
  unit: string
  selling_price: number
}

export default function ProductForm({ product, categories, existingProducts = [], returnTo }: { product?: P; categories: Category[]; existingProducts?: ExistingProduct[]; returnTo?: string }) {
  const backHref = safeReturn(returnTo, '/stock')
  const [state, action, pending] = useActionState(saveProduct, undefined)
  const [nameVal, setNameVal] = useState(String(product?.name ?? ''))
  const [skuVal, setSkuVal] = useState(String(product?.sku ?? ''))
  const [skuManual, setSkuManual] = useState(Boolean(product))
  const existingSkus = useMemo(() => existingProducts.map((p) => p.sku), [existingProducts])
  const similarProducts = useMemo(() => {
    const q = nameVal.trim().toLowerCase()
    if (q.length < 2) return []
    const words = q.split(/\s+/).filter(Boolean)
    return existingProducts
      .map((item) => {
        const pn = item.name.toLowerCase()
        const ps = item.sku.toLowerCase()
        let score = 0
        if (pn === q) score = 100
        else if (pn.startsWith(q)) score = 80
        else if (pn.includes(q) || ps === q) score = 60
        else if (words.every((w) => pn.includes(w))) score = 40
        return { item, score }
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
      .slice(0, 6)
      .map((x) => x.item)
  }, [nameVal, existingProducts])
  const hasExactNameMatch = Boolean(
    nameVal.trim() && similarProducts.some((p) => p.name.trim().toLowerCase() === nameVal.trim().toLowerCase())
  )
  const currentUnit = product?.unit ?? 'pcs'
  const hasCustomLegacyUnit = Boolean(currentUnit && !(PRODUCT_UNITS as readonly string[]).includes(currentUnit))
  const [unit, setUnit] = useState(currentUnit)
  const [stockVal, setStockVal] = useState(product ? String(product.current_stock ?? 0) : '')
  const stockChanged = Boolean(product) && stockVal.trim() !== '' && Number(stockVal) !== Number(product?.current_stock ?? 0)

  const f = (name: string, label: string, opts: { type?: string; step?: string; disabled?: boolean } = {}) => (
    <div><label className="label">{label}</label>
      <input name={name} type={opts.type ?? 'text'} inputMode={opts.type === 'number' ? 'decimal' : undefined} step={opts.step} disabled={opts.disabled}
        defaultValue={product?.[name] ?? ''} className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60" /></div>
  )
  return (
    <form action={action} className="card max-w-3xl space-y-4 p-6">
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="returnTo" value={backHref} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="order-1">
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
        <div className="order-3 sm:order-2">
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
        {similarProducts.length > 0 && (
          <div className={`order-2 rounded-lg border p-3 text-xs sm:order-3 sm:col-span-2 ${hasExactNameMatch ? 'border-red-300 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30' : 'border-amber-300 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'}`}>
            <div className={`mb-2 font-semibold ${hasExactNameMatch ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-200'}`}>
              {hasExactNameMatch
                ? 'Exact product name already exists — edit the existing item to avoid duplicates:'
                : `Similar existing products (${similarProducts.length}) — already in stock:`}
            </div>
            <div className="divide-y rounded-md border bg-white dark:bg-slate-900">
              {similarProducts.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{m.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{m.sku}</span> · Stock: {num(m.current_stock)} {m.unit} · Sell: {money(m.selling_price)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link href={`/stock/${m.id}`} className="btn-outline px-2 py-1 text-[11px]">View</Link>
                    <Link href={`/stock/${m.id}/edit`} className="btn px-2 py-1 text-[11px]">Edit Existing</Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="order-4 sm:col-span-2 grid gap-4 sm:grid-cols-2">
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
              type="number" inputMode="decimal"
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
      </div>
      {stockChanged && (
        <div>
          <label className="label">Stock Adjustment Reason (optional)</label>
          <input name="stock_reason" placeholder="e.g. Physical count, restock, or damaged units" className="input" />
        </div>
      )}
      <label className="block"><span className="label">Barcode</span>
        <input name="barcode" className="input" maxLength={80} defaultValue={product?.barcode ?? ''} placeholder="Leave blank to generate automatically" onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />
        <span className="text-xs text-slate-500">{product?.barcode ? 'Changing this code invalidates printed labels.' : 'Enter an existing code or leave blank. Print labels from Stock → View.'}</span></label>
      <ProductPhoto initial={product?.image_url} />
      <div><label className="label">Description</label>
        <textarea name="description" defaultValue={product?.description ?? ''} className="input" rows={3} /></div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2"><button className="btn max-md:flex-1" disabled={pending}>{pending ? 'Saving…' : 'Save Product'}</button>
        <Link href={backHref} className="btn-outline">Cancel</Link></div>
    </form>
  )
}
