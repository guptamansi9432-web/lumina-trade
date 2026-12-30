'use client'
import { useRef, useState, type RefObject } from 'react'
import { Search, X } from 'lucide-react'
import { useCatalog, type CatalogItem as PosProduct } from './useCatalog'
import ScanButton from './ScanButton'
import { createClient } from '@/lib/supabase/client'
import { money, num } from '@/lib/utils'

export default function SaleCatalog({ products, categories, searchRef, cartQtyMap, addToCart, allowNegativeStock, onScanning }: {
  products: PosProduct[]
  categories: {id:string;name:string}[]
  searchRef: RefObject<HTMLInputElement | null>
  cartQtyMap: Map<string, number>
  addToCart: (product: PosProduct) => void
  onScanning: (active: boolean) => void
  allowNegativeStock: boolean
}) {
  const [compact, setCompact] = useState(false)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<string>(products.length > 0 ? 'frequent' : 'all')
  const [scanMessage, setScanMessage] = useState('')
  const queue = useRef<string[]>([])
  const scanning = useRef(false)
  const latest = useRef({ cartQtyMap, addToCart })
  latest.current = { cartQtyMap, addToCart }
  const frequent = !search && tab === 'frequent'
  const catalog = useCatalog(search, search || tab === 'all' || frequent ? null : tab, !frequent)
  const visibleProducts = frequent ? products : catalog.rows
  async function scan(code: string, camera = false) {
    if (!code.trim()) return
    // Clear immediately so a fast keyboard scanner can enter the next code.
    setSearch('')
    if (!camera) searchRef.current?.focus()
    queue.current.push(code.trim())
    if (scanning.current) return
    scanning.current = true
    onScanning(true)
    const failures: string[] = []
    let last = ''
    try {
      while (queue.current.length) {
        const next = queue.current.shift()!
        setScanMessage('Checking code ' + next + '…')
        const { data, error } = await createClient().rpc('catalog_search', { p_query: next, p_exact: true })
        const product: PosProduct | undefined = data?.[0]
        if (error || !product || data.length !== 1) {
          failures.push(next + (error ? ' (lookup failed)' : ' (no unique match)'))
          continue
        }
        const inCart = latest.current.cartQtyMap.get(product.id) ?? 0
        if (!allowNegativeStock && inCart + 1 > product.current_stock) {
          failures.push(next + ' (insufficient stock)')
          continue
        }
        latest.current.addToCart(product)
        last = 'Added ' + product.name + ' · ' + num(inCart + 1) + ' in cart'
      }
      setScanMessage(failures.length ? 'Check these scans before saving — ' + failures.join(', ') : last)
    } finally {
      scanning.current = false
      onScanning(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative max-md:sticky max-md:top-[3.75rem] max-md:z-10">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchRef}
          type="text"
          value={search}
          aria-label="Search by product, SKU or barcode" onChange={(e) => { setSearch(e.target.value); setScanMessage('') }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
              e.preventDefault()
              void scan(e.currentTarget.value)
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

      <div className="flex gap-1.5 max-lg:overflow-x-auto max-lg:py-1 max-lg:[&>button]:min-h-11 max-lg:[&>button]:shrink-0 lg:flex-wrap">
        {products.length > 0 && (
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

      <div className="flex flex-wrap items-start justify-between gap-2">
        <ScanButton onRead={code => scan(code, true)} />
        <button type="button" className={compact ? 'btn' : 'btn-outline'} aria-pressed={compact}
          onClick={() => { setCompact(!compact); if (!compact && products.length) { setSearch(''); setTab('frequent') } }}>
          Quick billing
        </button>
      </div>
      {scanMessage && <p className="text-sm" role="status">{scanMessage}</p>}
      {catalog.error && <button type="button" className="btn-outline" onClick={catalog.loadMore}>Search failed · Retry</button>}
      {visibleProducts.length > 0 ? (
        <div className={compact ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-5' : 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4'}>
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
                className={`card relative flex min-w-0 flex-col justify-between ${compact ? 'p-2' : 'p-3.5'} text-left transition-all ${
                  out
                    ? 'cursor-not-allowed opacity-45'
                    : maxed
                      ? 'cursor-not-allowed border-amber-400/70'
                      : 'hover:border-brand/60 hover:shadow active:scale-[0.99]'
                } ${inCart > 0 ? 'ring-1 ring-brand border-brand' : ''}`}
              >
                {!compact && p.image_url && <img loading="lazy" alt="" src={p.image_url} className="mb-2 h-20 w-full rounded-lg bg-white object-contain" />}
                {inCart > 0 && (
                  <span className="absolute right-2 top-2 rounded-full bg-[#4c0bb0] px-2 py-0.5 text-[10px] font-bold text-white">
                    ×{inCart}
                  </span>
                )}
                <div className="max-w-full break-words pr-7 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                  {p.name}
                </div>
                <div className="mt-1 max-w-full font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {p.sku}
                </div>
                <div className={compact ? 'text-sm font-bold text-brand dark:text-violet-300' : 'mt-2.5 max-w-full break-words text-base font-bold text-brand dark:text-violet-300'}>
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
          {catalog.busy ? 'Searching…' : 'No matching products found.'}
        </div>
      )}
      {!frequent && catalog.more && <button type="button" disabled={catalog.busy} className="btn-outline w-full" onClick={catalog.loadMore}>Load more products</button>}
    </div>
  )
}
