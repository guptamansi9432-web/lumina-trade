'use client'
import { cents, invoiceTotals } from '@/lib/invoice'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronUp, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { createSale } from '@/app/(app)/doc-actions'
import { money, normPhone, num, todayStr } from '@/lib/utils'

import { usePartyChoices, type CatalogItem as PosProduct } from './useCatalog'
import SaleEntry from './SaleEntry'
import type { SelectableProduct } from './ProductSelect'
import SaleCatalog from './SaleCatalog'
import { useCartFeedback } from './useCartFeedback'
import { useUnsaved } from './useUnsaved'

export type PosCategory = {
  id: string
  name: string
}

type CartItem = {
  additions: number
  product_id: string
  qty: string
  price: string
}

export default function PosSaleForm({
  vision,
  products,
  categories,
  taxEnabled,
  taxRate,
  canEditPrice,
  allowNegativeStock,
}: {
  vision: boolean
  products: PosProduct[]
  categories: PosCategory[]
  taxEnabled: boolean
  taxRate: number
  canEditPrice: boolean
  allowNegativeStock: boolean
}) {
  const router = useRouter()
  const searchRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const catalogRef = useRef<HTMLDivElement>(null)
  const paymentRef = useRef<HTMLDivElement>(null)
  const cartRef = useRef<HTMLDivElement>(null)

  const [state, formAction, pending] = useActionState(createSale, undefined)
  const [scanning, setScanning] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [key, setKey] = useState('')
  useEffect(() => {
    setKey(crypto.randomUUID())
    // Let desktop cashiers scan immediately without opening a mobile keyboard.
    if (window.matchMedia('(pointer: fine)').matches && document.activeElement === document.body) {
      searchRef.current?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (state?.redirectTo) {
      setRedirecting(true)
      router.push(state.redirectTo)
    }
  }, [state, router])

  const [cart, setCart] = useState<CartItem[]>([])
  const { notice, prepareSound } = useCartFeedback(cart)
  const [party, setParty] = useState('')
  const [np, setNp] = useState<{ name: string; mobile: string } | null>(null)
  const [discount, setDiscount] = useState('0')
  const [method, setMethod] = useState<'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'>('cash')
  const [status, setStatus] = useState<'paid' | 'partial' | 'unpaid'>('paid')
  const [partial, setPartial] = useState('')
  const [cashReceived, setCashReceived] = useState('')
  const [useAdvance, setUseAdvance] = useState('')
  const [addAdvance, setAddAdvance] = useState('')
  const [docDate, setDocDate] = useState(todayStr())
  const [notes, setNotes] = useState('')
  const [showMore, setShowMore] = useState(false)

  const [prodMap, setProdMap] = useState(() => new Map<string, SelectableProduct>())
  const choices = usePartyChoices('sale', [], party, np?.mobile)
  const parties = choices.rows
  useUnsaved(cart.length > 0 && !redirecting && !state?.redirectTo)

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>()
    cart.forEach((c) => m.set(c.product_id, (m.get(c.product_id) ?? 0) + (Number(c.qty) || 0)))
    return m
  }, [cart])

  const canAddProduct = (p: SelectableProduct, delta = 1) => {
    if (allowNegativeStock) return true
    const inCart = cartQtyMap.get(p.id) ?? 0
    return Number((inCart + delta).toFixed(3)) <= Number(p.current_stock)
  }

  const addToCart = (p: SelectableProduct, qty = 1, price = p.selling_price) => {
    if (!canAddProduct(p, qty)) return
    setProdMap(prev => new Map(prev).set(p.id, p))
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product_id === p.id)
      if (idx >= 0) {
        if (!allowNegativeStock && Number((Number(prev[idx].qty) + qty).toFixed(3)) > p.current_stock) return prev
        return prev.map((x, i) =>
          i === idx ? { ...x, additions: x.additions + 1, qty: String(Number(((Number(x.qty) || 0) + qty).toFixed(3))) } : x
        )
      }
      return [...prev, { product_id: p.id, additions: 1, qty: String(qty), price: String(price ?? 0) }]
    })
  }

  const stepQty = (id: string, delta: number) => {
    const prod = prodMap.get(id)
    if (!prod) return
    setCart((prev) =>
      prev.flatMap((x) => {
        if (x.product_id !== id) return [x]
        const next = Number(((Number(x.qty) || 0) + delta).toFixed(3))
        if (next <= 0) return []
        if (!allowNegativeStock && next > Number(prod.current_stock)) return [x]
        return [{ ...x, additions: x.additions + (delta > 0 ? 1 : 0), qty: String(next) }]
      })
    )
  }

  const setCartItem = (id: string, patch: Partial<CartItem>) => {
    setCart((prev) => prev.map((x) => (x.product_id === id ? { ...x, ...patch } : x)))
  }

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((x) => x.product_id !== id))
  }

  const matchedByMobile = useMemo(() => {
    if (!np?.mobile) return null
    const target = normPhone(np.mobile)
    return target ? parties.find((p) => normPhone(p.mobile) === target) ?? null : null
  }, [np, parties])

  const selectedParty = useMemo(
    () => (party ? parties.find((p) => p.id === party) ?? null : matchedByMobile),
    [party, parties, matchedByMobile]
  )

  const availableAdvance = useMemo(
    () => (selectedParty ? Math.max(Number(selectedParty.advance_balance ?? 0), 0) : 0),
    [selectedParty]
  )

  const hasCustomerTarget = Boolean(selectedParty || np?.name?.trim())
  const { subtotal, disc, tax, total, maxUseAdvance, advUsed, advAdded, netPayable, paid, outstanding } = invoiceTotals({
    rows: cart, customer: hasCustomerTarget, availableAdvance,
    discount, taxEnabled, taxRate, useAdvance, addAdvance, status, partial,
  })
  const receivedNum = Number(cashReceived) || 0
  const toCollect = cents(netPayable + advAdded)
  const changeToReturn = method === 'cash' && status === 'paid' && receivedNum > toCollect ? cents(receivedNum - toCollect) : 0

  const totalUnits = cart.reduce((s, r) => s + (Number(r.qty) || 0), 0)

  const payload = JSON.stringify({
    party_id: party || null,
    new_party: np && (np.name.trim() || np.mobile.trim()) ? { name: np.name.trim(), mobile: np.mobile.trim() } : null,
    items: cart.map((r) => ({ product_id: r.product_id, quantity: Number(r.qty), unit_price: Number(r.price) })),
    discount: disc,
    charges: 0,
    tax,
    method,
    paid,
    advance_used: advUsed,
    advance_added: advAdded,
    doc_date: docDate,
    key,
    notes,
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (cart.length > 0 && !scanning && !pending && !redirecting && key) {
          e.preventDefault()
          formRef.current?.requestSubmit()
        }
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cart.length, pending, redirecting, key, scanning])

  return (
    <form ref={formRef} onClickCapture={prepareSound}
      onKeyDownCapture={e => { if (e.key === 'Enter') prepareSound() }}
      onSubmit={e => { if (scanning) e.preventDefault() }} action={formAction} className="space-y-4">
      <input type="hidden" name="payload" value={payload} />
      <div role="status" className="pointer-events-none fixed inset-x-0 top-16 z-50 !mt-0 flex justify-center px-4">
        {notice && (
          <div key={notice.id + ':' + notice.qty} className="cart-added flex max-w-sm min-w-0 items-center gap-2 rounded-full bg-emerald-800 px-4 py-2 text-sm font-medium text-white shadow-lg">
            <ShoppingBag size={17} className="shrink-0" />
            {notice.count > 1 ? <span>Added {notice.count} products to cart</span> : <>
              <span className="truncate">{prodMap.get(notice.id)?.name}</span>
              <span className="shrink-0">· {notice.qty} in cart</span>
            </>}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-bold">New Sale</h1>
          <span className="hidden text-xs text-slate-500 dark:text-slate-400 sm:inline">Apna Mart · Inventory &amp; Trade</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-slate-500 dark:text-slate-400 lg:inline">
            Shortcuts: <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">/</kbd> search ·{' '}
            <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Enter</kbd> scan code ·{' '}
            <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> save
          </span>
          <Link href="/sales" prefetch={false} className="btn-outline">
            Sales list
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div ref={catalogRef} className="min-w-0 scroll-mt-20 lg:col-span-7 xl:col-span-8">
          <SaleEntry vision={vision} disabled={pending || redirecting || scanning} cart={cart} canEditPrice={canEditPrice}
            allowNegativeStock={allowNegativeStock} addToCart={addToCart} />
          <SaleCatalog onScanning={setScanning} products={products} categories={categories} searchRef={searchRef}
            cartQtyMap={cartQtyMap} addToCart={addToCart} allowNegativeStock={allowNegativeStock} />

          {/* Mobile quick cart bar */}
          {cart.length > 0 && (
            <div className="sticky bottom-3 z-10 mt-3 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden">
              <button
                type="button"
                onClick={() => cartRef.current?.scrollIntoView({ block: 'start' })}
                className="btn min-h-12 w-full flex-wrap justify-between px-3 shadow-lg"
              >
                <span className="flex items-center gap-2"><ShoppingBag size={16} />{cart.length} {cart.length === 1 ? 'item' : 'items'}</span>
                <span>Checkout · {money(toCollect)}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Customer, Cart & Checkout */}
        <div ref={cartRef} className="card min-w-0 scroll-mt-20 space-y-4 p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
          <div className="flex items-center justify-between lg:hidden">
            <h2 className="font-semibold">Checkout</h2>
            <button type="button" className="btn-outline" onClick={() => catalogRef.current?.scrollIntoView()}>
              <Plus size={16} />Add products
            </button>
          </div>
          {/* Customer selector */}
          <div className="space-y-2">
          {!np && <input aria-label="Find party by name or phone" className="input mb-2" placeholder="Find customer by name or phone" value={choices.query} onChange={e => choices.setQuery(e.target.value)} />}
          {choices.failed && <p role="alert" className="text-sm text-red-600">Could not refresh matches. Try again.</p>}
            <div className="flex gap-2">
              <select aria-label="Select party"
                value={party}
                onChange={(e) => {
                  setParty(e.target.value)
                  setNp(null)
                  if (!e.target.value) {
                    setUseAdvance('')
                    setAddAdvance('')
                  }
                }}
                className="input"
              >
                <option value="">Walk-in customer</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.mobile ? ` (${p.mobile})` : ''}
                    {Number(p.advance_balance ?? 0) > 0 ? ` — Adv ${money(p.advance_balance)}` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-outline whitespace-nowrap"
                onClick={() => {
                  setParty('')
                  setNp(np ? null : { name: '', mobile: '' })
                }}
              >
                {np ? 'Cancel' : 'New'}
              </button>
            </div>

            {np && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="input"
                    placeholder="Name"
                    value={np.name}
                    onChange={(e) => setNp({ ...np, name: e.target.value })}
                  />
                  <input
                    className="input"
                    inputMode="tel" placeholder="Mobile"
                    value={np.mobile}
                    onChange={(e) => setNp({ ...np, mobile: e.target.value })}
                  />
                </div>
                {matchedByMobile && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Matches <b>{matchedByMobile.name}</b> (Adv: {money(matchedByMobile.advance_balance ?? 0)})
                  </p>
                )}
              </div>
            )}

            {selectedParty && (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Available Advance: <b className="text-emerald-700 dark:text-emerald-400">{money(availableAdvance)}</b>
              </div>
            )}
          </div>

          {/* Cart header & rows */}
          <div className="border-t pt-3">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Cart · {cart.length} {cart.length === 1 ? 'item' : 'items'} ({num(totalUnits)} qty)</span>
              {cart.length > 2 && (
                <button type="button" className="min-h-11 px-2 text-sm text-brand lg:hidden"
                  onClick={() => paymentRef.current?.scrollIntoView()}>Payment ↓</button>
              )}
            </div>

            {cart.length > 0 ? (
              <div className="space-y-2.5 lg:max-h-64 lg:overflow-y-auto lg:pr-1">
                {cart.map((item) => {
                  const p = prodMap.get(item.product_id)
                  if (!p) return null
                  const lineTotal = (Number(item.qty) || 0) * (Number(item.price) || 0)
                  const maxStock = allowNegativeStock ? undefined : Number(p.current_stock)
                  return (
                    <div key={item.product_id} className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-lg border bg-slate-50/70 p-2.5 lg:flex lg:justify-between dark:bg-slate-800/40">
                      <div className="col-span-2 min-w-0 flex-1 max-lg:pr-10">
                        <div className="break-words lg:truncate text-sm font-medium">{p.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="min-w-0 truncate font-mono">{p.sku}</span>
                          <span>·</span>
                          {canEditPrice ? (
                            <input
                              type="number" inputMode="decimal"
                              min="0"
                              step="0.01"
                              aria-label={`Price for ${p.name}`}
                              value={item.price}
                              onChange={(e) => setCartItem(item.product_id, { price: e.target.value })}
                              className="h-11 w-24 shrink-0 rounded lg:h-auto lg:w-16 border bg-white px-1.5 py-0.5 text-xs text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                            />
                          ) : (
                            <span>{money(item.price)}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => stepQty(item.product_id, -1)}
                          className="flex h-11 w-11 lg:h-7 lg:w-7 items-center justify-center rounded-md border bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number" inputMode="decimal"
                          min="0.001"
                          max={maxStock}
                          step="any"
                          aria-label={`Quantity for ${p.name}`}
                          value={item.qty}
                          onChange={(e) => setCartItem(item.product_id, { qty: e.target.value })}
                          className="h-11 w-16 lg:h-7 lg:w-12 rounded-md border bg-white text-center text-xs font-semibold dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={!canAddProduct(p, 1)}
                          onClick={() => stepQty(item.product_id, 1)}
                          className="flex h-11 w-11 lg:h-7 lg:w-7 items-center justify-center rounded-md border bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <div className="min-w-0 break-words text-right lg:w-16 text-sm font-semibold">{money(lineTotal)}</div>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => removeFromCart(item.product_id)}
                        className="max-lg:absolute max-lg:right-1 max-lg:top-1 p-3 lg:p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tap a product or search to add items
              </div>
            )}
          </div>

          {/* Totals */}
          <div ref={paymentRef} className="scroll-mt-20 space-y-2 border-t pt-3 text-sm">
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Subtotal</span>
              <span>{money(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span>Discount</span>
              <input
                type="number" inputMode="decimal"
                min="0"
                step="0.01"
                aria-label="Discount"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="input h-8 w-24 py-1 text-right text-sm"
              />
            </div>
            {taxEnabled && (
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Tax ({taxRate}%)</span>
                <span>{money(tax)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t pt-2">
              <span className="text-base font-bold">Total</span>
              <span className="text-2xl font-bold">{money(total)}</span>
            </div>
            {advUsed > 0 && (
              <>
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                  <span>Used from Advance</span>
                  <span>-{money(advUsed)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Net Payable</span>
                  <span>{money(netPayable)}</span>
                </div>
              </>
            )}
            {status !== 'paid' && (
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Outstanding</span>
                <span>{money(outstanding)}</span>
              </div>
            )}
            {advAdded > 0 && (
              <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                <span>Added to Customer Advance</span>
                <b>+{money(advAdded)}</b>
              </div>
            )}
          </div>

          <div className="space-y-2 lg:hidden">
            <div className="label">Payment status</div>
            <div role="group" aria-label="Payment status" className="grid grid-cols-3 gap-2">
              {([['paid', 'Paid'], ['partial', 'Partial'], ['unpaid', 'Unpaid']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
                  className={status === value ? 'btn px-1' : 'btn-outline px-1'}>{label}</button>
              ))}
            </div>
          </div>

          {/* Payment method quick pills */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {([['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => setMethod(m)}
                  className={`rounded-lg border py-2 text-sm font-medium transition-colors max-lg:min-h-11 ${
                    method === m
                      ? 'border-[#4c0bb0] bg-[#4c0bb0] text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {method === 'cash' && status === 'paid' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50/70 px-3 py-2 text-xs dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Cash received</span>
                  <input
                    type="number" inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder={String(toCollect || 0)}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="input h-7 w-20 max-lg:w-28 py-0.5 text-xs"
                  />
                </div>
                <div className="text-right">
                  <span className="text-slate-500 dark:text-slate-400">Change </span>
                  <b className="text-sm text-emerald-700 dark:text-emerald-400">{money(changeToReturn)}</b>
                </div>
              </div>
            )}
          </div>

          {status === 'partial' && (
            <label className="block">
              <span className="label">Amount Paid</span>
              <input type="number" inputMode="decimal" min="0" max={netPayable} step="0.01"
                className="input" value={partial} onChange={e => setPartial(e.target.value)} />
            </label>
          )}

          {/* Expandable Date / Payment Status / Advance / Notes */}
          <div className="border-t pt-2">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="flex w-full items-center justify-between max-lg:min-h-11 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <span>Sale Date, Advance<span className="hidden lg:inline">, Status</span> &amp; Notes</span>
              {showMore ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showMore && (
              <div className="mt-3 space-y-3 text-xs">
                <div className="grid gap-2 lg:grid-cols-2">
                  <div>
                    <label className="label">Sale Date</label>
                    <input type="date" className="input h-9 text-xs" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
                  </div>
                  <div className="hidden lg:block">
                    <label className="label">Payment Status</label>
                    <select className="input h-9 text-xs" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                      <option value="paid">Paid</option>
                      <option value="partial">Partially Paid</option>
                      <option value="unpaid">Unpaid</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="label mb-0">Use Advance</label>
                      {maxUseAdvance > 0 && (
                        <button type="button" onClick={() => setUseAdvance(String(maxUseAdvance))} className="text-[11px] font-medium text-brand hover:underline">
                          Max
                        </button>
                      )}
                    </div>
                    <input
                      type="number" inputMode="decimal"
                      min="0"
                      max={maxUseAdvance}
                      step="0.01"
                      disabled={maxUseAdvance <= 0}
                      placeholder={availableAdvance > 0 ? String(maxUseAdvance) : '0'}
                      className="input h-9 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                      value={useAdvance}
                      onChange={(e) => setUseAdvance(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Add Advance</label>
                    <input
                      type="number" inputMode="decimal"
                      min="0"
                      step="0.01"
                      disabled={!hasCustomerTarget}
                      placeholder={hasCustomerTarget ? '0.00' : 'Select customer'}
                      className="input h-9 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                      value={addAdvance}
                      onChange={(e) => setAddAdvance(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Other Method</label>
                    <select className="input h-9 text-xs" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Notes</label>
                    <input className="input h-9 text-xs" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes" />
                  </div>
                </div>
              </div>
            )}
          </div>

          {state?.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}

          <div className="space-y-2">
            <button
              type="submit"
              className="btn h-11 w-full text-base"
              disabled={scanning || pending || redirecting || cart.length === 0 || (!key)}
            >
              {pending ? 'Saving…' : redirecting ? 'Opening…' : `Save Sale · ${money(total)}`}
            </button>
            <button
              type="button"
              disabled={scanning || (cart.length === 0 && disc === 0)}
              onClick={() => {
                if (cart.length && !confirm('Clear all items from this sale?')) return
                setCart([])
                setProdMap(new Map())
                setDiscount('0')
                setCashReceived('')
                setPartial('')
                setUseAdvance('')
                setAddAdvance('')
              }}
              className="btn-outline w-full"
            >
              Clear cart
            </button>
          </div>
        </div>
      </div>

    </form>
  )
}
