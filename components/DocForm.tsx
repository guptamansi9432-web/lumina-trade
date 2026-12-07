'use client'
import { useActionState, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Trash2 } from 'lucide-react'
import { money } from '@/lib/utils'
import { DOC, type Kind } from '@/lib/docs'

type Product = { id: string; name: string; sku: string; unit: string; selling_price: number; purchase_price: number; current_stock: number }
type Row = { k: number; product_id: string; qty: string; price: string }
type Act = (s: any, f: FormData) => Promise<{ error?: string } | undefined>
export type DocInitial = {
  id: string
  party_id: string | null
  items: { product_id: string; quantity: number; unit_price: number }[]
  discount: number
  charges?: number
  tax: number
  subtotal: number
  total: number
  paid_amount: number
  payment_method: string
  payment_status: string
  notes: string | null
}
let seq = 100

export default function DocForm({ kind, parties, products, taxEnabled, taxRate, canEditPrice, initial, action }:
  { kind: Kind; parties: { id: string; name: string }[]; products: Product[]; taxEnabled: boolean; taxRate: number; canEditPrice: boolean; initial?: DocInitial; action: Act }) {
  const sale = kind === 'sale', c = DOC[kind]
  const [state, formAction, pending] = useActionState(action, undefined)
  const [key, setKey] = useState('')
  useEffect(() => setKey(crypto.randomUUID()), [])

  const initStatus = initial
    ? (initial.paid_amount <= 0 ? 'unpaid' : initial.paid_amount < initial.total ? 'partial' : 'paid')
    : 'paid'

  const [party, setParty] = useState(initial?.party_id ?? '')
  const [np, setNp] = useState<{ name: string; mobile: string } | null>(null)
  const [rows, setRows] = useState<Row[]>(
    initial?.items.length
      ? initial.items.map((it, idx) => ({ k: idx + 1, product_id: it.product_id, qty: String(it.quantity), price: String(it.unit_price) }))
      : [{ k: 0, product_id: '', qty: '1', price: '' }]
  )
  const [discount, setDiscount] = useState(initial ? String(initial.discount) : '0')
  const [charges, setCharges] = useState(initial?.charges != null ? String(initial.charges) : '0')
  const [method, setMethod] = useState(initial?.payment_method ?? 'cash')
  const [status, setStatus] = useState(initStatus)
  const [partial, setPartial] = useState(initial && initStatus === 'partial' ? String(initial.paid_amount) : '')
  const [notes, setNotes] = useState(initial?.notes ?? '')

  const origQtyByProduct = useMemo(() => {
    const m = new Map<string, number>()
    if (sale && initial) {
      initial.items.forEach((it) => m.set(it.product_id, (m.get(it.product_id) ?? 0) + Number(it.quantity)))
    }
    return m
  }, [sale, initial])

  const byId = (id: string) => products.find((p) => p.id === id)
  const setRow = (k: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...patch } : x)))
  const pick = (k: number, id: string) => { const p = byId(id); setRow(k, { product_id: id, price: p ? String(sale ? p.selling_price : p.purchase_price) : '' }) }
  const subtotal = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.price) || 0), 0)
  const disc = Math.min(Number(discount) || 0, subtotal)
  const tax = taxEnabled
    ? Math.round((subtotal - disc) * taxRate) / 100
    : (initial && subtotal === Number(initial.subtotal) && disc === Number(initial.discount) ? Number(initial.tax) : 0)
  const total = subtotal - disc + tax + (sale ? 0 : Number(charges) || 0)
  const paid = status === 'paid' ? total : status === 'unpaid' ? 0 : Number(partial) || 0
  const payload = JSON.stringify({
    ...(initial ? { id: initial.id } : {}),
    party_id: party || null, new_party: np?.name ? np : null,
    items: rows.map((r) => ({ product_id: r.product_id, quantity: Number(r.qty), unit_price: Number(r.price) })),
    discount: disc, charges: sale ? 0 : Number(charges) || 0, tax, method, paid, key, notes,
  })
  const over = (r: Row) => {
    if (!sale || !r.product_id) return false
    const prod = byId(r.product_id)
    if (!prod) return false
    const totalRequested = rows
      .filter((x) => x.product_id === r.product_id)
      .reduce((s, x) => s + (Number(x.qty) || 0), 0)
    return totalRequested > Number(prod.current_stock) + (origQtyByProduct.get(r.product_id) ?? 0)
  }
  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="payload" value={payload} />
      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <div><label className="label">{sale ? 'Customer' : 'Supplier'}</label>
          <div className="flex gap-2">
            <select value={party} onChange={(e) => { setParty(e.target.value); setNp(null) }} className="input">
              <option value="">{sale ? 'Walk-in customer' : 'Select supplier'}</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <button type="button" className="btn-outline whitespace-nowrap" onClick={() => { setParty(''); setNp(np ? null : { name: '', mobile: '' }) }}>{np ? 'Cancel' : 'New'}</button></div>
          {np && <div className="mt-2 grid grid-cols-2 gap-2">
            <input className="input" placeholder="Name" value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} />
            <input className="input" placeholder="Mobile" value={np.mobile} onChange={(e) => setNp({ ...np, mobile: e.target.value })} /></div>}</div>
        <div><label className="label">Notes</label><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <div className="card space-y-3 p-4 sm:p-5">
        <div className="hidden grid-cols-12 gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 md:grid">
          <div className="col-span-5">Product</div>
          <div className="col-span-2">Qty</div>
          <div className="col-span-2">{sale ? 'Selling' : 'Purchase'} price</div>
          <div className="col-span-2 text-right">Total</div>
          <div className="col-span-1" />
        </div>
        <div className="space-y-3 md:space-y-2">
          {rows.map((r) => (
            <div key={r.k} className="grid grid-cols-2 gap-2 rounded-lg border p-3 md:grid-cols-12 md:items-start md:border-0 md:p-0">
              <div className="col-span-2 md:col-span-5">
                <label className="label md:hidden">Product</label>
                <select className="input" value={r.product_id} onChange={(e) => pick(r.k, e.target.value)}>
                  <option value="">Select product…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku}){sale ? ` — ${p.current_stock} ${p.unit}` : ''}</option>)}</select>
                {over(r) && <div className="mt-1 text-xs text-red-600 dark:text-red-400">Exceeds available stock</div>}
              </div>
              <div className="col-span-1 md:col-span-2">
                <label className="label md:hidden">Qty</label>
                <input type="number" min="0" step="any" className="input" value={r.qty} onChange={(e) => setRow(r.k, { qty: e.target.value })} />
              </div>
              <div className="col-span-1 md:col-span-2">
                <label className="label md:hidden">{sale ? 'Selling' : 'Purchase'} price</label>
                <input type="number" min="0" step="0.01" className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60" disabled={sale && !canEditPrice} value={r.price} onChange={(e) => setRow(r.k, { price: e.target.value })} />
              </div>
              <div className="col-span-2 flex items-center justify-between pt-1 text-sm md:col-span-2 md:justify-end md:pt-2">
                <span className="text-slate-500 dark:text-slate-400 md:hidden">Line total</span>
                <span className="font-medium">{money((Number(r.qty) || 0) * (Number(r.price) || 0))}</span>
                {rows.length > 1 && <button type="button" aria-label="Remove" className="p-1.5 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 md:hidden" onClick={() => setRows(rows.filter((x) => x.k !== r.k))}><Trash2 size={16} /></button>}
              </div>
              <div className="hidden justify-end pt-2 md:col-span-1 md:flex">
                {rows.length > 1 && <button type="button" aria-label="Remove" className="text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400" onClick={() => setRows(rows.filter((x) => x.k !== r.k))}><Trash2 size={16} /></button>}
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn-outline w-full sm:w-auto" onClick={() => setRows([...rows, { k: seq++, product_id: '', qty: '1', price: '' }])}><Plus size={16} />Add item</button>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-4 p-5">
          <div><label className="label">Payment method</label><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {['cash', 'upi', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}</option>)}</select></div>
          <div><label className="label">Payment status</label><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="paid">Paid</option><option value="partial">Partially Paid</option><option value="unpaid">Unpaid</option></select></div>
          {status === 'partial' && <div><label className="label">Amount paid</label><input type="number" min="0" step="0.01" className="input" value={partial} onChange={(e) => setPartial(e.target.value)} /></div>}
        </div>
        <div className="card space-y-2 p-5 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><b>{money(subtotal)}</b></div>
          <div className="flex items-center justify-between"><span>Discount</span><input type="number" min="0" step="0.01" className="input w-32 text-right" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          {!sale && <div className="flex items-center justify-between"><span>Additional charges</span><input type="number" min="0" step="0.01" className="input w-32 text-right" value={charges} onChange={(e) => setCharges(e.target.value)} /></div>}
          {(taxEnabled || tax > 0) && <div className="flex justify-between"><span>Tax{taxEnabled ? ` (${taxRate}%)` : ''}</span><b>{money(tax)}</b></div>}
          <div className="flex justify-between border-t pt-2 text-lg"><span>Grand total</span><b>{money(total)}</b></div>
          <div className="flex justify-between text-slate-500 dark:text-slate-400"><span>Outstanding</span><span>{money(Math.max(total - paid, 0))}</span></div>
        </div>
      </div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn" disabled={pending || (!initial && !key)}>
          {pending ? 'Saving…' : initial ? (sale ? 'Update Sale' : 'Update Purchase') : (sale ? 'Save Sale' : 'Save Purchase')}
        </button>
        <Link href={initial ? `${c.base}/${initial.id}` : c.base} className="btn-outline">Cancel</Link>
      </div>
    </form>
  )
}
