'use client'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronUp, Minus, Plus, Search, ShoppingBag, X } from 'lucide-react'
import { createSale } from '@/app/(app)/doc-actions'
import { money, normPhone, num, todayStr } from '@/lib/utils'

export type PosProduct = {
  id: string
  name: string
  sku: string
  unit: string
  selling_price: number
  purchase_price: number
  current_stock: number
  min_stock: number
  stock_status: string
  category_id: string | null
}

export type PosParty = {
  id: string
  name: string
  mobile?: string | null
  advance_balance?: number | null
}

export type PosCategory = {
  id: string
  name: string
}

type CartItem = {
  product_id: string
  qty: string
  price: string
}

export default function PosSaleForm({
  parties,
  products,
  categories,
  frequentIds,
  taxEnabled,
  taxRate,
  canEditPrice,
  allowNegativeStock,
}: {
  parties: PosParty[]
  products: PosProduct[]
  categories: PosCategory[]
  frequentIds: string[]
  taxEnabled: boolean
  taxRate: number
  canEditPrice: boolean
  allowNegativeStock: boolean
}) {
  const router = useRouter()
  const searchRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const cartRef = useRef<HTMLDivElement>(null)

  const [state, formAction, pending] = useActionState(createSale, undefined)
  const [redirecting, setRedirecting] = useState(false)
  const [key, setKey] = useState('')
  useEffect(() => setKey(crypto.randomUUID()), [])
  useEffect(() => {
    if (state?.redirectTo) {
      setRedirecting(true)
      router.push(state.redirectTo)
    }
  }, [state, router])

  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<string>(frequentIds.length > 0 ? 'frequent' : 'all')
  const [cart, setCart] = useState<CartItem[]>([])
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

  const prodMap = useMemo(() => {
    const m = new Map<string, PosProduct>()
    products.forEach((p) => m.set(p.id, p))
    return m
  }, [products])

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>()
    cart.forEach((c) => m.set(c.product_id, (m.get(c.product_id) ?? 0) + (Number(c.qty) || 0)))
    return m
  }, [cart])

  const frequentRank = useMemo(() => {
    const m = new Map<string, number>()
    frequentIds.forEach((id, i) => m.set(id, i))
    return m
  }, [frequentIds])

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const words = q ? q.split(/\s+/).filter(Boolean) : []

    let list = products
    if (q) {
      list = products
        .filter((p) => {
          const hay = `${p.name} ${p.sku}`.toLowerCase()
          return words.every((w) => hay.includes(w))
        })
        .sort((a, b) => {
          const apn = a.name.toLowerCase(), aps = a.sku.toLowerCase()
          const bpn = b.name.toLowerCase(), bps = b.sku.toLowerCase()
          const aExact = aps === q || apn === q ? 1 : 0
          const bExact = bps === q || bpn === q ? 1 : 0
          if (aExact !== bExact) return bExact - aExact
          const aStart = apn.startsWith(q) || aps.startsWith(q) ? 1 : 0
          const bStart = bpn.startsWith(q) || bps.startsWith(q) ? 1 : 0
          if (aStart !== bStart) return bStart - aStart
          return a.name.localeCompare(b.name)
        })
      return list
    }

    if (tab === 'frequent') {
      return [...products].sort((a, b) => {
        const ra = frequentRank.get(a.id)
        const rb = frequentRank.get(b.id)
        if (ra != null && rb != null) return ra - rb
        if (ra != null) return -1
        if (rb != null) return 1
        return a.name.localeCompare(b.name)
      })
    }
    if (tab !== 'all') {
      return products.filter((p) => p.category_id === tab)
    }
    return products
  }, [products, search, tab, frequentRank])

  const canAddProduct = (p: PosProduct, delta = 1) => {
    if (allowNegativeStock) return true
    const inCart = cartQtyMap.get(p.id) ?? 0
    return inCart + delta <= Number(p.current_stock)
  }

  const addToCart = (p: PosProduct) => {
    if (!canAddProduct(p, 1)) return
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product_id === p.id)
      if (idx >= 0) {
        return prev.map((x, i) =>
          i === idx ? { ...x, qty: String(Number(((Number(x.qty) || 0) + 1).toFixed(3))) } : x
        )
      }
      return [...prev, { product_id: p.id, qty: '1', price: String(p.selling_price ?? 0) }]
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
        return [{ ...x, qty: String(next) }]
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

  const subtotal = cart.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.price) || 0), 0)
  const disc = Math.min(Math.max(Number(discount) || 0, 0), subtotal)
  const tax = taxEnabled ? Math.round((subtotal - disc) * taxRate) / 100 : 0
  const total = Math.max(subtotal - disc + tax, 0)
  const maxUseAdvance = Math.min(availableAdvance, total)
  const advUsed = Math.min(Math.max(Number(useAdvance) || 0, 0), maxUseAdvance)
  const hasCustomerTarget = Boolean(selectedParty || np?.name?.trim())
  const advAdded = hasCustomerTarget ? Math.max(Number(addAdvance) || 0, 0) : 0
  const netPayable = Math.max(total - advUsed, 0)
  const paid = status === 'paid' ? netPayable : status === 'unpaid' ? 0 : Math.min(Math.max(Number(partial) || 0, 0), netPayable)
  const outstanding = Math.max(netPayable - paid, 0)
  const receivedNum = Number(cashReceived) || 0
  const changeToReturn = method === 'cash' && status === 'paid' && receivedNum > netPayable ? receivedNum - netPayable : 0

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
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (cart.length > 0 && !pending && !redirecting && key) {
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
  }, [cart.length, pending, redirecting, key])

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      <input type="hidden" name="payload" value={payload} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-bold">New Sale</h1>
          <span className="hidden text-xs text-slate-500 dark:text-slate-400 sm:inline">Apna Mart · Inventory &amp; Trade</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-slate-500 dark:text-slate-400 lg:inline">
            Shortcuts: <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">/</kbd> search ·{' '}
            <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Enter</kbd> add ·{' '}
            <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> save
          </span>
          <Link href="/sales" prefetch={false} className="btn-outline">
            Sales list
          </Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left: Product Search & Grid */}
        <div className="space-y-3 lg:col-span-7 xl:col-span-8">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const first = visibleProducts.find((p) => canAddProduct(p, 1))
                  if (first) {
                    addToCart(first)
                    setSearch('')
                  }
                }
              }}
              placeholder="Search product or scan barcode…"
              className="input h-11 pl-10 pr-9"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {frequentIds.length > 0 && (
              <button
                type="button"
                onClick={() => { setTab('frequent'); setSearch('') }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  tab === 'frequent' && !search
                    ? 'bg-[#4c0bb0] text-white'
                    : 'border bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                Frequent
              </button>
            )}
            <button
              type="button"
              onClick={() => { setTab('all'); setSearch('') }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === 'all' && !search
                  ? 'bg-[#4c0bb0] text-white'
                  : 'border bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => { setTab(cat.id); setSearch('') }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  tab === cat.id && !search
                    ? 'bg-[#4c0bb0] text-white'
                    : 'border bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {visibleProducts.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {visibleProducts.map((p) => {
                const stock = Number(p.current_stock ?? 0)
                const inCart = cartQtyMap.get(p.id) ?? 0
                const out = !allowNegativeStock && stock <= 0
                const maxed = !allowNegativeStock && inCart >= stock
                const low = stock > 0 && p.stock_status === 'low'

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out || maxed}
                    onClick={() => addToCart(p)}
                    className={`card relative flex flex-col justify-between p-3.5 text-left transition-all ${
                      out
                        ? 'cursor-not-allowed opacity-45'
                        : maxed
                          ? 'cursor-not-allowed border-amber-400/70'
                          : 'hover:border-brand/60 hover:shadow active:scale-[0.99]'
                    } ${inCart > 0 ? 'ring-1 ring-brand border-brand' : ''}`}
                  >
                    {inCart > 0 && (
                      <span className="absolute right-2 top-2 rounded-full bg-[#4c0bb0] px-2 py-0.5 text-[10px] font-bold text-white">
                        ×{inCart}
                      </span>
                    )}
                    <div className="pr-7 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {p.name}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {p.sku}
                    </div>
                    <div className="mt-2.5 text-base font-bold text-brand dark:text-violet-300">
                      {money(p.selling_price)}
                    </div>
                    <div
                      className={`mt-0.5 text-xs ${
                        out
                          ? 'text-slate-500 dark:text-slate-400'
                          : low
                            ? 'font-medium text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {out ? 'Out of stock' : low ? `Low: ${num(stock)} left` : `${num(stock)} in stock`}
                    </div>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching products found.
            </div>
          )}
        </div>

        {/* Right: Customer, Cart & Checkout */}
        <div ref={cartRef} className="card space-y-4 p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
          {/* Customer selector */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <select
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
                    placeholder="Mobile"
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
              <span>Cart · {cart.length} items ({num(totalUnits)} qty)</span>
            </div>

            {cart.length > 0 ? (
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {cart.map((item) => {
                  const p = prodMap.get(item.product_id)
                  if (!p) return null
                  const lineTotal = (Number(item.qty) || 0) * (Number(item.price) || 0)
                  const maxStock = allowNegativeStock ? undefined : Number(p.current_stock)
                  return (
                    <div key={item.product_id} className="flex items-center justify-between gap-2 rounded-lg border bg-slate-50/70 p-2.5 dark:bg-slate-800/40">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{p.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{p.sku}</span>
                          <span>·</span>
                          {canEditPrice ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`Price for ${p.name}`}
                              value={item.price}
                              onChange={(e) => setCartItem(item.product_id, { price: e.target.value })}
                              className="w-16 rounded border bg-white px-1.5 py-0.5 text-xs text-slate-900 dark:bg-slate-900 dark:text-slate-100"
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
                          className="flex h-7 w-7 items-center justify-center rounded-md border bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min="0.001"
                          max={maxStock}
                          step="any"
                          aria-label={`Quantity for ${p.name}`}
                          value={item.qty}
                          onChange={(e) => setCartItem(item.product_id, { qty: e.target.value })}
                          className="h-7 w-12 rounded-md border bg-white text-center text-xs font-semibold dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={!canAddProduct(p, 1)}
                          onClick={() => stepQty(item.product_id, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-md border bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <div className="w-16 text-right text-sm font-semibold">{money(lineTotal)}</div>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => removeFromCart(item.product_id)}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tap products on the left or search to add items
              </div>
            )}
          </div>

          {/* Totals */}
          <div className="space-y-2 border-t pt-3 text-sm">
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Subtotal</span>
              <span>{money(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span>Discount</span>
              <input
                type="number"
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

          {/* Payment method quick pills */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {([['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`rounded-lg border py-2 text-sm font-medium transition-colors ${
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
              <div className="flex items-center justify-between gap-2 rounded-lg border bg-slate-50/70 px-3 py-2 text-xs dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Cash received</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder={String(netPayable || 0)}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="input h-7 w-20 py-0.5 text-xs"
                  />
                </div>
                <div className="text-right">
                  <span className="text-slate-500 dark:text-slate-400">Change </span>
                  <b className="text-sm text-emerald-700 dark:text-emerald-400">{money(changeToReturn)}</b>
                </div>
              </div>
            )}
          </div>

          {/* Expandable Date / Payment Status / Advance / Notes */}
          <div className="border-t pt-2">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <span>Sale Date, Advance, Status &amp; Notes</span>
              {showMore ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showMore && (
              <div className="mt-3 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Sale Date</label>
                    <input type="date" className="input h-9 text-xs" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="label">Payment Status</label>
                    <select className="input h-9 text-xs" value={status} onChange={(e) => setStatus(e.target.value as any)}>
                      <option value="paid">Paid</option>
                      <option value="partial">Partially Paid</option>
                      <option value="unpaid">Unpaid</option>
                    </select>
                  </div>
                </div>

                {status === 'partial' && (
                  <div>
                    <label className="label">Amount Paid</label>
                    <input
                      type="number"
                      min="0"
                      max={netPayable}
                      step="0.01"
                      className="input h-9 text-xs"
                      value={partial}
                      onChange={(e) => setPartial(e.target.value)}
                    />
                  </div>
                )}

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
                      type="number"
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
                      type="number"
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
                    <select className="input h-9 text-xs" value={method} onChange={(e) => setMethod(e.target.value as any)}>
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

          {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}

          <div className="space-y-2">
            <button
              type="submit"
              className="btn h-11 w-full text-base"
              disabled={pending || redirecting || cart.length === 0 || (!key)}
            >
              {pending ? 'Saving…' : redirecting ? 'Opening…' : `Save Sale · ${money(netPayable)}`}
            </button>
            <button
              type="button"
              disabled={cart.length === 0 && disc === 0}
              onClick={() => {
                setCart([])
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

      {/* Mobile quick cart bar */}
      {cart.length > 0 && (
        <div className="fixed inset-x-4 bottom-16 z-20 md:hidden">
          <button
            type="button"
            onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="btn flex w-full items-center justify-between shadow-lg"
          >
            <span className="flex items-center gap-2"><ShoppingBag size={16} />{cart.length} items ({num(totalUnits)} qty)</span>
            <span>Checkout · {money(netPayable)}</span>
          </button>
        </div>
      )}
    </form>
  )
}
