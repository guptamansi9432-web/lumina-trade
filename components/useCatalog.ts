'use client'
import { useEffect, useState } from 'react'
import type { DatabaseRows } from '@/lib/database.generated'
import { createClient } from '@/lib/supabase/client'
import type { Kind } from '@/lib/docs'

export type CatalogItem = Pick<DatabaseRows['products'], 'id' | 'name' | 'sku' | 'barcode' | 'unit' | 'selling_price' | 'purchase_price' | 'current_stock' | 'min_stock' | 'stock_status' | 'category_id' | 'image_url'>
export type PartyChoice = Pick<DatabaseRows['customers'], 'id' | 'name'> & Partial<Pick<DatabaseRows['customers'], 'mobile' | 'advance_balance'>>

export function useCatalog(query: string, category: string | null, enabled = true) {
  const key = JSON.stringify([query, category])
  const [state, setState] = useState({ key: '', rows: [] as CatalogItem[], more: false, error: false })
  const [page, setPage] = useState({ key, offset: 0 })
  const offset = page.key === key ? page.offset : 0
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setBusy(true)
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().rpc('catalog_search', {
        p_query: query, p_category: category, p_offset: offset,
      }).abortSignal(controller.signal)
      if (controller.signal.aborted) return
      const batch: CatalogItem[] = data ?? []
      setState(prev => ({
        key, error: !!error, more: batch.length > 24,
        rows: [...(prev.key === key ? prev.rows.slice(0, offset) : []), ...batch.slice(0, 24)],
      }))
      setBusy(false)
    }, query ? 200 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, category, query, offset, enabled, page])
  return {
    rows: state.key === key ? state.rows : [],
    error: enabled && state.key === key && state.error,
    busy: enabled && (busy || state.key !== key),
    more: state.key === key && state.more,
    loadMore: () => setPage({ key, offset: state.rows.length }),
  }
}

export function usePartyChoices(kind: Kind, initial: PartyChoice[], selected: string, mobile?: string) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState(initial)
  const [failed, setFailed] = useState(false)
  const term = mobile || query
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().rpc('party_search', {
        p_kind: kind, p_query: term, p_selected: selected || null,
      }).abortSignal(controller.signal)
      if (!controller.signal.aborted) {
        setFailed(!!error)
        if (data) setRows(data)
      }
    }, 220)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [kind, term, selected])
  return { query, setQuery, rows, failed }
}
