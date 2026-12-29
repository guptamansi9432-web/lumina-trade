'use client'
import { cents, invoiceTotals } from '@/lib/invoice'
import { useActionState, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { money, normPhone, todayStr } from '@/lib/utils'
import { DOC, type Kind } from '@/lib/docs'
import { usePartyChoices } from './useCatalog'
import { useUnsaved } from './useUnsaved'
import BillUpload, { type BillDraft } from './BillUpload'
import PurchaseProductDialog from './PurchaseProductDialog'
import ProductSelect, { type SelectableProduct } from '@/components/ProductSelect'

type Party = { id: string; name: string; mobile?: string | null; advance_balance?: number }
type Product = SelectableProduct
type Row = { k: number; product_id: string; qty: string; price: string; printed?: string; suggestion?: string; uncertain?: boolean }
type Result = { error?: string; redirectTo?: string } | undefined
type Act = (s: Result, f: FormData) => Promise<Result>
export type DocInitial = {
  id: string
  version: number
  party_id: string | null
  items: { product_id: string; quantity: number; unit_price: number }[]
  discount: number
  charges?: number
  tax: number
  subtotal: number
  total: number
  paid_amount: number
  advance_used?: number
  advance_added?: number
  payment_method: string
  payment_status: string
  doc_date?: string
  notes: string | null
}


export default function DocForm({ kind, parties: initialParties, products: initialProducts, taxEnabled, taxRate, canEditPrice, initial, action }:
  { kind: Kind; parties: Party[]; products: Product[]; taxEnabled: boolean; taxRate: number; canEditPrice: boolean; initial?: DocInitial; action: Act }) {
  const sale = kind === 'sale', c = DOC[kind]
  const router = useRouter()
  const [state, formAction, pending] = useActionState(action, undefined)
  const [redirecting, setRedirecting] = useState(false)
  const [key, setKey] = useState('')
  useEffect(() => setKey(crypto.randomUUID()), [])
  useEffect(() => {
    if (state?.redirectTo) {
      setRedirecting(true)
      router.push(state.redirectTo)
    }
  }, [state, router])

  const oldAdvUsed = sale ? Number(initial?.advance_used ?? 0) : 0
  const oldAdvAdded = sale ? Number(initial?.advance_added ?? 0) : 0
  const oldCashPaid = initial ? Math.max(Number(initial.paid_amount ?? 0) - oldAdvUsed, 0) : 0
  const oldNetTotal = initial ? Math.max(Number(initial.total ?? 0) - oldAdvUsed, 0) : 0
  const initStatus = initial
    ? (oldNetTotal === 0 ? 'paid' : oldCashPaid <= 0 ? 'unpaid' : oldCashPaid < oldNetTotal ? 'partial' : 'paid')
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
  const [partial, setPartial] = useState(initial && initStatus === 'partial' ? String(oldCashPaid) : '')
  const [useAdvance, setUseAdvance] = useState(oldAdvUsed > 0 ? String(oldAdvUsed) : '')
  const [addAdvance, setAddAdvance] = useState(oldAdvAdded > 0 ? String(oldAdvAdded) : '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [docDate, setDocDate] = useState(initial?.doc_date ?? todayStr())

  const [newProduct, setNewProduct] = useState<{ row: Row; name: string } | null>(null)
  const [products,setProducts] = useState(initialProducts)
  const choices = usePartyChoices(kind, initialParties, party, np?.mobile)
  const parties = choices.rows
  const [dirty,setDirty] = useState(false)
  useUnsaved(dirty && !redirecting && !state?.redirectTo)

  const [bill, setBill] = useState<BillDraft | null>(null)
  const [billTax, setBillTax] = useState('')
  function applyBill(draft: BillDraft) {
    if (dirty && !confirm('Replace the current purchase draft with this bill?')) return
    setBill(draft)
    setParty(draft.supplierId)
    choices.setQuery(draft.supplier)
    setNp(null)
    setDocDate(draft.date ?? '')
    setNotes(draft.reference ? 'Bill #' + draft.reference : '')
    setProducts(draft.products.filter((p): p is Product => !!p))
    setRows(draft.items.map((item, i) => ({
      k: i, product_id: draft.products[i]?.id ?? '', suggestion: item.name, printed: [item.code, item.name].filter(Boolean).join(' '),
      qty: String(item.qty), price: String(item.price), uncertain: item.uncertain,
    })))
    setCharges(String(draft.charges))
    setDiscount(String(draft.discount))
    setBillTax(String(draft.tax))
    setStatus('')
    setPartial('')
    setMethod(draft.method ?? '')
    setDirty(true)
    document.getElementById('purchase-review')?.scrollIntoView({ block: 'start' })
  }

  const matchedByMobile = useMemo(() => {
    if (!sale || !np?.mobile) return null
    const target = normPhone(np.mobile)
    return target ? parties.find((p) => normPhone(p.mobile) === target) ?? null : null
  }, [sale, np, parties])

  const selectedParty = useMemo(
    () => (party ? parties.find((p) => p.id === party) ?? null : matchedByMobile),
    [party, parties, matchedByMobile]
  )

  const availableAdvance = useMemo(() => {
    if (!sale || !selectedParty) return 0
    const raw = Number(selectedParty.advance_balance ?? 0)
    if (initial && selectedParty.id === initial.party_id) {
      return cents(Math.max(raw + oldAdvUsed - oldAdvAdded, oldAdvUsed))
    }
    return Math.max(raw, 0)
  }, [sale, selectedParty, initial, oldAdvUsed, oldAdvAdded])

  const origQtyByProduct = useMemo(() => {
    const m = new Map<string, number>()
    if (sale && initial) {
      initial.items.forEach((it) => m.set(it.product_id, (m.get(it.product_id) ?? 0) + Number(it.quantity)))
    }
    return m
  }, [sale, initial])

  const byId = (id: string) => products.find((p) => p.id === id)
  const setRow = (k: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...patch } : x)))
  const pick = (k: number, id: string, p?: Product) => {
    if (p && !byId(id)) setProducts(prev => [...prev, p])
    setDirty(true)
    const row = rows.find(r => r.k === k)
    setRow(k, { product_id: id, price: row?.printed ? row.price : p ? String(sale ? p.selling_price : p.purchase_price) : '' })
  }
  const hasCustomerTarget = Boolean(selectedParty || np?.name?.trim())
  const { subtotal, disc, tax, total, maxUseAdvance, advUsed, advAdded, netPayable, paid, outstanding } = invoiceTotals({
    rows, initial, charges: sale ? undefined : charges, customer: sale && hasCustomerTarget,
    availableAdvance: sale ? availableAdvance : 0,
    taxOverride: bill ? Number(billTax) : undefined,
    discount, taxEnabled, taxRate, useAdvance, addAdvance, status, partial,
  })
  const payload = JSON.stringify({
    ...(initial ? { id: initial.id, version: initial.version } : {}),
    party_id: party || null,
    new_party: np && (np.name.trim() || np.mobile.trim()) ? { name: np.name.trim(), mobile: np.mobile.trim() } : null,
    items: rows.map((r) => ({ product_id: r.product_id, quantity: Number(r.qty), unit_price: Number(r.price) })),
    discount: disc, charges: sale ? 0 : Number(charges) || 0, tax, method, paid,
    advance_used: advUsed, advance_added: advAdded,
    doc_date: docDate,
    key, notes,
  })
  const unmatched = bill ? rows.filter(r => !r.product_id) : []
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
    <>
    {!sale && !initial && <BillUpload disabled={pending || redirecting} onApply={applyBill} />}
    <form id="purchase-review" onChange={() => setDirty(true)} onSubmit={e => {
      if (initial && (oldCashPaid > paid || initial.payment_method !== method || new FormData(e.currentTarget).has('refresh_costs'))
        && !confirm('Apply these changes to the invoice and its financial history?')) e.preventDefault()
    }} action={formAction} className="scroll-mt-20 space-y-3 md:space-y-6">
      <nav aria-label="Invoice sections" className="card sticky top-[3.75rem] z-20 grid grid-cols-3 divide-x text-sm font-semibold text-brand md:hidden">
        <button type="button" className="min-h-11" onClick={() => document.getElementById('purchase-review')?.scrollIntoView()}>Details</button>
        <button type="button" className="min-h-11" onClick={() => document.getElementById('invoice-items')?.scrollIntoView()}>Items</button>
        <button type="button" className="min-h-11" onClick={() => document.getElementById('invoice-payment')?.scrollIntoView()}>Payment</button>
      </nav>
      {bill && <div className="card space-y-1 p-4 text-sm" role="status">
        <b>Review the purchase before saving</b>
        <p>Check quantities, units and prices against the photo. {unmatched.length} unmatched lines.</p>
        {!party && !np && <p className="text-amber-700 dark:text-amber-400">Select a supplier or use New to add {bill.supplier || 'one'}.</p>}
        {!docDate && <p className="text-amber-700 dark:text-amber-400">Enter the purchase date.</p>}
      </div>}
      <input type="hidden" name="payload" value={payload} />
      <div className="card grid grid-cols-1 gap-3 p-3 md:grid-cols-3 md:gap-4 md:p-5">
        <div><label className="label">{sale ? 'Customer' : 'Supplier'}</label>
          {!np && <input aria-label="Find party by name or phone" className="input mb-2" placeholder="Find by name or phone" value={choices.query} onChange={e => choices.setQuery(e.target.value)} />}
          {choices.failed && <p role="alert" className="text-sm text-red-600">Could not refresh matches. Try again.</p>}
          <div className="flex gap-2">
            <select aria-label="Select party" value={party} onChange={(e) => { setParty(e.target.value); setNp(null); if (!e.target.value) { setUseAdvance(''); setAddAdvance('') } }} className="input">
              <option value="">{sale ? 'Walk-in customer' : 'Select supplier'}</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {sale && p.mobile ? ` (${p.mobile})` : ''}
                  {sale && Number(p.advance_balance ?? 0) > 0 ? ` — Adv ${money(p.advance_balance)}` : ''}
                </option>
              ))}
            </select>
            <button type="button" className="btn-outline whitespace-nowrap" onClick={() => { setParty(''); setNp(np ? null : { name: bill?.supplier ?? '', mobile: '' }) }}>{np ? 'Cancel' : 'New'}</button></div>
          {np && <div className="mt-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <input className="input" placeholder="Name" value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} />
              <input className="input" inputMode="tel" placeholder="Mobile" value={np.mobile} onChange={(e) => setNp({ ...np, mobile: e.target.value })} />
            </div>
            {matchedByMobile && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Matches existing customer: <b>{matchedByMobile.name}</b> (Advance: {money(matchedByMobile.advance_balance ?? 0)}) — will link to this profile.
              </p>
            )}
          </div>}
          {sale && selectedParty && (
            <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Available Advance: <b className="text-emerald-700 dark:text-emerald-400">{money(availableAdvance)}</b>
            </div>
          )}
        </div>
        <div>
          <label className="label">{sale ? 'Sale Date' : 'Purchase Date'}</label>
          <input type="date" required={!!bill} className="input" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Entry / updated date is tracked as today automatically.</p>
        </div>
        <div><label className="label">Notes</label><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <div id="invoice-items" className="card scroll-mt-32 space-y-3 p-2 sm:p-5">
        <div className="flex items-center justify-between px-1 py-1 text-sm font-semibold md:hidden">
          <span>Items ({rows.filter(r => r.product_id).length})</span>
          <span>Subtotal {money(subtotal)}</span>
        </div>
        <div className="hidden grid-cols-12 gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 md:grid">
          <div className="col-span-5">Product</div>
          <div className="col-span-2">Qty</div>
          <div className="col-span-2">{sale ? 'Selling' : 'Purchase'} price</div>
          <div className="col-span-2 text-right">Total</div>
          <div className="col-span-1" />
        </div>
        <div className="space-y-3 md:space-y-2">
          {rows.map((r, index) => (
            <div key={r.k} id={`invoice-line-${r.k}`} className="grid scroll-mt-32 grid-cols-2 gap-2 rounded-lg border p-3 md:grid-cols-12 md:items-start md:border-0 md:p-0">
              <div className="col-span-2 md:col-span-5">
                <label className="label md:hidden">Product {index + 1}</label>
                <ProductSelect suggestion={r.suggestion} products={products} value={r.product_id} sale={sale} remote
                  onChange={(id, p) => pick(r.k, id, p)}
                  onCreate={sale ? undefined : name => setNewProduct({ row: r, name })} />
                {r.printed && <p className="mt-1 break-words text-xs">Bill · {r.printed}
                  {!r.product_id && <strong className="text-amber-700 dark:text-amber-400"> · Select product</strong>}
                  {r.uncertain && <strong className="text-amber-700 dark:text-amber-400"> · Verify quantity and price</strong>}
                </p>}
                {over(r) && <div className="mt-1 text-xs text-red-600 dark:text-red-400">Exceeds available stock</div>}
              </div>
              <div className="col-span-1 md:col-span-2">
                <label className="label md:hidden">Qty</label>
                <input type="number" inputMode="decimal" min="0" step="any" className="input" value={r.qty} onChange={(e) => setRow(r.k, { qty: e.target.value })} />
              </div>
              <div className="col-span-1 md:col-span-2">
                <label className="label md:hidden">{sale ? 'Selling' : 'Purchase'} price</label>
                <input type="number" inputMode="decimal" min="0" step="0.01" className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60" disabled={sale && !canEditPrice} required={!!bill} value={r.price} onChange={(e) => setRow(r.k, { price: e.target.value })} />
              </div>
              <div className="col-span-2 flex items-center justify-between pt-1 text-sm md:col-span-2 md:justify-end md:pt-2">
                <span className="text-slate-500 dark:text-slate-400 md:hidden">Line total</span>
                <span className="font-medium">{money((Number(r.qty) || 0) * (Number(r.price) || 0))}</span>
                {rows.length > 1 && <button type="button" aria-label={`Remove item ${index + 1}`} className="p-3 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 md:hidden" onClick={() => { setDirty(true); setRows(rows.filter((x) => x.k !== r.k)) }}><Trash2 size={16} /></button>}
              </div>
              <div className="hidden justify-end pt-2 md:col-span-1 md:flex">
                {rows.length > 1 && <button type="button" aria-label="Remove" className="text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400" onClick={() => { setDirty(true); setRows(rows.filter((x) => x.k !== r.k)) }}><Trash2 size={16} /></button>}
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn-outline w-full sm:w-auto" onClick={() => setRows([...rows, { k: Math.max(0,...rows.map(row => row.k)) + 1, product_id: '', qty: '1', price: '' }])}><Plus size={16} />Add item</button>
      </div>
      <div id="invoice-payment" className="grid scroll-mt-32 grid-cols-1 gap-3 md:gap-6 lg:grid-cols-2">
        <div className="card space-y-4 p-3 md:p-5">
          <div><label className="label">Payment method</label><select required={!!bill} className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {bill && <option value="">Choose method</option>}
            {['cash', 'upi', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}</option>)}</select></div>
          {initial && method !== initial.payment_method && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Changing the method moves all retained payments{sale ? ' and any advance deposited on this invoice' : ''} to the selected method.
            </p>
          )}
          <div><label className="label">Payment status</label><select required={!!bill} className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            {bill && <option value="">Choose payment status</option>}
            <option value="paid">Paid</option><option value="partial">Partially Paid</option><option value="unpaid">Unpaid</option></select></div>
          {status === 'partial' && <div><label className="label">Amount paid</label><input type="number" inputMode="decimal" min="0" max={netPayable} required={!!bill} step="0.01" className="input" value={partial} onChange={(e) => setPartial(e.target.value)} /></div>}
          {sale && (
            <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="label mb-0">Use Advance</label>
                  {maxUseAdvance > 0 && (
                    <button type="button" onClick={() => setUseAdvance(String(maxUseAdvance))} className="text-xs font-medium text-brand hover:underline">
                      Max ({money(maxUseAdvance)})
                    </button>
                  )}
                </div>
                <input
                  type="number" inputMode="decimal"
                  min="0"
                  max={maxUseAdvance}
                  step="0.01"
                  disabled={maxUseAdvance <= 0}
                  placeholder={availableAdvance > 0 ? `Up to ${money(maxUseAdvance)}` : 'No advance available'}
                  className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                  value={useAdvance}
                  onChange={(e) => setUseAdvance(e.target.value)}
                />
                {Number(useAdvance) > maxUseAdvance && (
                  <div className="mt-1 text-xs text-amber-600 dark:text-amber-400">Capped at {money(maxUseAdvance)}</div>
                )}
              </div>
              <div>
                <label className="label">Add Advance</label>
                <input
                  type="number" inputMode="decimal"
                  min="0"
                  step="0.01"
                  disabled={!hasCustomerTarget}
                  placeholder={hasCustomerTarget ? 'Extra advance deposit' : 'Select or add customer'}
                  className="input disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                  value={addAdvance}
                  onChange={(e) => setAddAdvance(e.target.value)}
                />
                {!hasCustomerTarget && (
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select or enter a customer to save advance.</div>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="card space-y-2 p-3 md:p-5 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><b>{money(subtotal)}</b></div>
          <div className="flex items-center justify-between"><span>Discount</span><input type="number" inputMode="decimal" min="0" step="0.01" className="input w-32 text-right" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          {!sale && <div className="flex items-center justify-between"><span>Additional charges</span><input type="number" inputMode="decimal" min="0" step="0.01" className="input w-32 text-right" value={charges} onChange={(e) => setCharges(e.target.value)} /></div>}
          {bill && <label className="flex items-center justify-between gap-2">Extra tax (exclude GST already in prices)
            <input type="number" inputMode="decimal" min="0" step="0.01" required className="input w-32 text-right" value={billTax} onChange={e => setBillTax(e.target.value)} />
          </label>}
          {!bill && (taxEnabled || tax > 0) && <div className="flex justify-between"><span>Tax{taxEnabled && !initial ? ` (${taxRate}%)` : ''}</span><b>{money(tax)}</b></div>}
          <div className="flex justify-between border-t pt-2 text-lg"><span>Grand total</span><b>{money(total)}</b></div>
          {bill && <p role="status" className={bill.total === total ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400'}>
            {bill.total == null ? 'Could not read the bill total. Check it against the photo.' :
              bill.total === total ? 'Matches scanned bill total' :
              'Scanned total ' + money(bill.total) + ' · Difference ' + money(Math.abs(cents(total - bill.total)))}
          </p>}
          {sale && advUsed > 0 && (
            <>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400"><span>Used from Advance</span><span>-{money(advUsed)}</span></div>
              <div className="flex justify-between font-semibold"><span>Net Payable</span><span>{money(netPayable)}</span></div>
            </>
          )}
          <div className="flex justify-between text-slate-500 dark:text-slate-400"><span>Outstanding</span><span>{money(outstanding)}</span></div>
          {sale && advAdded > 0 && (
            <div className="flex justify-between border-t pt-2 text-emerald-700 dark:text-emerald-400"><span>Added to Customer Advance</span><b>+{money(advAdded)}</b></div>
          )}
        </div>
      </div>
      {initial && (initial.total !== total || initial.paid_amount !== cents(paid + advUsed)) && (
        <div role="status" className="card space-y-1 p-4 text-sm">
          <h2 className="font-semibold">Review changes</h2>
          <p>Total {money(initial.total)} → {money(total)}</p>
          <p>Paid including advance {money(initial.paid_amount)} → {money(cents(paid + advUsed))}</p>
          <p>Outstanding {money(initial.total - initial.paid_amount)} → {money(outstanding)}</p>
        </div>
      )}
      {sale && initial && canEditPrice && (
        <label className="card flex cursor-pointer items-start gap-3 p-4 text-sm">
          <input type="checkbox" name="refresh_costs" value="yes" className="mt-1 h-4 w-4 shrink-0 accent-brand" />
          <span>
            <span className="block font-medium">Update purchase costs using current product prices</span>
            <span className="mt-1 block text-slate-500 dark:text-slate-400">
              This recalculates profit for every item on this invoice. Leave unchecked to keep original costs.
              New products always use current costs.
            </span>
          </span>
        </label>
      )}
      {unmatched.length > 0 && <div className="space-y-2">
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">Select a product for each unmatched line or remove it before saving.</p>
        <button type="button" className="btn-outline w-full md:hidden"
          onClick={() => document.getElementById(`invoice-line-${unmatched[0].k}`)?.scrollIntoView()}>
          Go to first unmatched item ({unmatched.length} left)
        </button>
      </div>}
      {bill && <label key={status + payload} className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 shrink-0 accent-brand" required />I checked the supplier, items, total and payment against the bill.
      </label>}
      {state?.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn max-md:flex-1" disabled={unmatched.length > 0 || pending || redirecting || (!initial && !key)}>
          {pending ? 'Saving…' : redirecting ? 'Opening…' : initial ? (sale ? 'Update Sale' : 'Update Purchase') : (sale ? 'Save Sale' : 'Save Purchase')}
        </button>
        <Link href={initial ? `${c.base}/${initial.id}` : c.base} className="btn-outline">Cancel</Link>
      </div>
    </form>
    {newProduct && <PurchaseProductDialog
      name={newProduct.name}
      price={newProduct.row.product_id ? '' : newProduct.row.price}
      onCancel={() => setNewProduct(null)}
      onCreated={product => {
        pick(newProduct.row.k, product.id, product)
        setNewProduct(null)
      }}
    />}
    </>
  )
}
