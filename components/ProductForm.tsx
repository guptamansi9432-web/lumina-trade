'use client'
import { useActionState } from 'react'
import Link from 'next/link'
import { saveProduct } from '@/app/(app)/stock/actions'

type P = Record<string, any>
type Category = { id: string; name: string }

export default function ProductForm({ product, categories }: { product?: P; categories: Category[] }) {
  const [state, action, pending] = useActionState(saveProduct, undefined)
  const f = (name: string, label: string, opts: { type?: string; step?: string; disabled?: boolean } = {}) => (
    <div><label className="label">{label}</label>
      <input name={name} type={opts.type ?? 'text'} step={opts.step} disabled={opts.disabled}
        defaultValue={product?.[name] ?? ''} className="input disabled:bg-slate-100" /></div>
  )
  return (
    <form action={action} className="card max-w-3xl space-y-4 p-6">
      {product && <input type="hidden" name="id" value={product.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {f('name', 'Product Name')}{f('sku', 'SKU / Product Code')}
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
        {f('unit', 'Unit')}
        {f('purchase_price', 'Purchase Price', { type: 'number', step: '0.01' })}
        {f('selling_price', 'Selling Price', { type: 'number', step: '0.01' })}
        {!product && f('opening_stock', 'Opening Stock', { type: 'number', step: '0.001' })}
        {f('min_stock', 'Minimum Stock Alert', { type: 'number', step: '0.001' })}
      </div>
      <div><label className="label">Description</label>
        <textarea name="description" defaultValue={product?.description ?? ''} className="input" rows={3} /></div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-2"><button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save Product'}</button>
        <Link href="/stock" className="btn-outline">Cancel</Link></div>
    </form>
  )
}
