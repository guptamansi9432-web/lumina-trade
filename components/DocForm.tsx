'use client'
import { useActionState, useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { money } from '@/lib/utils'
import type { Kind } from '@/lib/docs'

type Product = { id: string; name: string; sku: string; unit: string; selling_price: number; purchase_price: number; current_stock: number }
type Row = { k: number; product_id: string; qty: string; price: string }
type Act = (s: any, f: FormData) => Promise<{ error?: string } | undefined>
let seq = 1

export default function DocForm({ kind, parties, products, taxEnabled, taxRate, canEditPrice, action }:
  { kind: Kind; parties: { id: string; name: string }[]; products: Product[]; taxEnabled: boolean; taxRate: number; canEditPrice: boolean; action: Act }) {
  const sale = kind === 'sale'
  const [state, formAction, pending] = useActionState(action, undefined)
  const [key, setKey] = useState('')
  useEffect(() => setKey(crypto.randomUUID()), [])
  const [party, setParty] = useState(''), [np, setNp] = useState<{ name: string; mobile: string } | null>(null)
  const [rows, setRows] = useState<Row[]>([{ k: 0, product_id: '', qty: '1', price: '' }])
  const [discount, setDiscount] = useState('0'), [charges, setCharges] = useState('0')
  const [method, setMethod] = useState('cash'), [status, setStatus] = useState('paid'), [partial, setPartial] = useState('')
  const [notes, setNotes] = useState('')
  const byId = (id: string) => products.find((p) => p.id === id)
  const setRow = (k: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...patch } : x)))
  const pick = (k: number, id: string) => { const p = byId(id); setRow(k, { product_id: id, price: p ? String(sale ? p.selling_price : p.purchase_price) : '' }) }
  const subtotal = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.price) || 0), 0)
  const disc = Math.min(Number(discount) || 0, subtotal)
  const tax = taxEnabled ? Math.round((subtotal - disc) * taxRate) / 100 : 0
  const total = subtotal - disc + tax + (sale ? 0 : Number(charges) || 0)
  const paid = status === 'paid' ? total : status === 'unpaid' ? 0 : Number(partial) || 0
  const payload = JSON.stringify({
    party_id: party || null, new_party: np?.name ? np : null,
    items: rows.map((r) => ({ product_id: r.product_id, quantity: Number(r.qty), unit_price: Number(r.price) })),
    discount: disc, charges: sale ? 0 : Number(charges) || 0, tax, method, paid, key, notes,
  })
  const over = (r: Row) => sale && byId(r.product_id) && Number(r.qty) > byId(r.product_id)!.current_stock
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
      <div className="card overflow-x-auto p-5">
        <table className="w-full min-w-[640px] text-sm"><thead className="text-left text-slate-500 dark:text-slate-400"><tr><th className="pb-2">Product</th><th className="w-28 pb-2">Qty</th><th className="w-36 pb-2">{sale ? 'Selling' : 'Purchase'} price</th><th className="w-32 pb-2 text-right">Total</th><th className="w-10" /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.k}><td className="py-1 pr-2"><select className="input" value={r.product_id} onChange={(e) => pick(r.k, e.target.value)}>
              <option value="">Select product…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku}){sale ? ` — ${p.current_stock} ${p.unit}` : ''}</option>)}</select>
              {over(r) && <div className="text-xs text-red-600 dark:text-red-400">Exceeds available stock</div>}</td>
              <td className="py-1 pr-2"><input type="number" min="0" step="any" className="input" value={r.qty} onChange={(e) => setRow(r.k, { qty: e.target.value })} /></td>
              <td className="py-1 pr-2"><input type="number" min="0" step="0.01" className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60" disabled={sale && !canEditPrice} value={r.price} onChange={(e) => setRow(r.k, { price: e.target.value })} /></td>
              <td className="py-1 text-right">{money((Number(r.qty) || 0) * (Number(r.price) || 0))}</td>
              <td className="py-1 text-right">{rows.length > 1 && <button type="button" aria-label="Remove" onClick={() => setRows(rows.filter((x) => x.k !== r.k))}><Trash2 size={16} /></button>}</td></tr>))}</tbody></table>
        <button type="button" className="btn-outline mt-3" onClick={() => setRows([...rows, { k: seq++, product_id: '', qty: '1', price: '' }])}><Plus size={16} />Add item</button>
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
          {taxEnabled && <div className="flex justify-between"><span>Tax ({taxRate}%)</span><b>{money(tax)}</b></div>}
          <div className="flex justify-between border-t pt-2 text-lg"><span>Grand total</span><b>{money(total)}</b></div>
          <div className="flex justify-between text-slate-500 dark:text-slate-400"><span>Outstanding</span><span>{money(Math.max(total - paid, 0))}</span></div>
        </div>
      </div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <button className="btn" disabled={pending || !key}>{pending ? 'Saving…' : sale ? 'Save Sale' : 'Save Purchase'}</button>
    </form>
  )
}
