'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCatalog } from './useCatalog'
import { Search, X } from 'lucide-react'
import { money, num } from '@/lib/utils'

export type SelectableProduct = {
  id: string
  name: string
  sku: string
  unit: string
  selling_price: number
  purchase_price: number
  current_stock: number
}

const fmtLabel = (p: SelectableProduct) => `${p.name} (${p.sku})`

export default function ProductSelect({
  products, remote = false, suggestion,
  value,
  sale,
  onChange, onCreate,
}: {
  remote?: boolean
  suggestion?: string
  products: SelectableProduct[]
  value: string
  sale: boolean
  onCreate?: (name: string) => void
  onChange: (productId: string, product?: SelectableProduct) => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const selected = useMemo(() => products.find((p) => p.id === value) ?? null, [products, value])
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState(selected ? fmtLabel(selected) : '')
  const [hi, setHi] = useState(0)

  useEffect(() => {
    if (!editing) setQuery(selected ? fmtLabel(selected) : '')
  }, [selected, editing])

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
        setEditing(false)
        setQuery(selected ? fmtLabel(selected) : '')
      }
    }
    document.addEventListener('pointerdown', onDocDown)
    return () => document.removeEventListener('pointerdown', onDocDown)
  }, [selected])

  const catalog = useCatalog(editing ? query : '', null, remote && open)
  const local = useMemo(() => {
    const q = editing ? query.trim().toLowerCase() : ''
    if (!q) return products.slice(0, 50)
    const words = q.split(/\s+/).filter(Boolean)
    return products
      .map((p) => {
        const pn = p.name.toLowerCase()
        const ps = p.sku.toLowerCase()
        const hay = `${pn} ${ps}`
        if (!words.every((w) => hay.includes(w))) return { p, score: 0 }
        let score = 20
        if (pn === q || ps === q) score = 100
        else if (pn.startsWith(q) || ps.startsWith(q)) score = 80
        else if (hay.includes(q)) score = 60
        return { p, score }
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
      .slice(0, 50)
      .map((x) => x.p)
  }, [products, query, editing])

  useEffect(() => {
    setHi(0)
  }, [query, open])

  const filtered = remote ? catalog.rows : local
  const pickItem = (p: SelectableProduct) => {
    setOpen(false)
    setEditing(false)
    setQuery(fmtLabel(p))
    onChange(p.id,p)
  }

  const clearItem = () => {
    setEditing(false)
    setQuery('')
    setOpen(true)
    onChange('')
  }

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative flex items-center">
        <Search size={15} className="pointer-events-none absolute left-3 text-slate-400" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder="Search product or SKU…"
          value={query}
          onFocus={(e) => {
            setOpen(true)
            if (selected) e.currentTarget.select()
            else if (suggestion) {
              setEditing(true)
              setQuery(suggestion)
              const input = e.currentTarget
              requestAnimationFrame(() => input.select())
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setEditing(true)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setHi((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHi((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter' && open) {
              e.preventDefault()
              if (filtered[hi]) pickItem(filtered[hi])
            } else if (e.key === 'Escape') {
              setOpen(false)
              setEditing(false)
              setQuery(selected ? fmtLabel(selected) : '')
            }
          }}
          className="input pl-8 pr-8"
        />
        {(query || value) && (
          <button
            type="button"
            aria-label="Clear product"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clearItem}
            className="absolute right-2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {onCreate && (
            <button type="button" className="sticky top-0 w-full border-b bg-white px-3 py-3 text-left text-sm font-semibold text-brand hover:underline dark:bg-slate-900"
              onClick={() => {
                setOpen(false)
                setEditing(false)
                onCreate(editing ? query.trim() : '')
              }}>
              + Add new product to stock
            </button>
          )}
          {filtered.length ? (
            filtered.map((p, idx) => {
              const isSelected = p.id === value
              const isHi = idx === hi
              const outOfStock = sale && p.current_stock <= 0
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickItem(p)}
                  className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 ${
                    isSelected
                      ? 'bg-[#4c0bb0]/10 dark:bg-violet-950/60'
                      : isHi
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{p.sku}</span>
                      {' · '}
                      <span className={outOfStock ? 'font-medium text-red-600 dark:text-red-400' : ''}>
                        {num(p.current_stock)} {p.unit}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {money(sale ? p.selling_price : p.purchase_price)}
                  </div>
                </button>
              )
            })
          ) : (
            <div className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
              {catalog.busy ? 'Searching…' : catalog.error ? 'Search unavailable' : 'No matching products found'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
