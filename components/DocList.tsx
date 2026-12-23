import Link from 'next/link'
import DocumentDays from './DocumentDays'
import { documentDays } from '@/lib/document-days'
import { LoaderCircle, ScanLine, Plus } from 'lucide-react'
import { createClient, readAll } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { qs, TZ, PAGE, pageSize, clean } from '@/lib/utils'
import { Suspense } from 'react'
import { Pager } from '@/components/ui'
import ListViewLink from './ListViewLink'
import DocumentRows from './DocumentRows'

export type DocListParams = { q?: string; status?: string; page?: string; size?: string; view?: string }

export default function DocList({ kind, sp }: { kind: Kind; sp: DocListParams }) {
  const c = DOC[kind], size = pageSize(sp.size)
  const grouped = sp.view === 'date'
  const params = { q: sp.q, status: sp.status, size: size !== PAGE ? String(size) : undefined }
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{c.title}</h1>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {kind === 'purchase' && <Link href="/purchases/new#bill-upload" className="btn-outline flex-1 whitespace-nowrap"><ScanLine size={16} />Upload bill</Link>}
          <Link href={`${c.base}/new`} className="btn flex-1 whitespace-nowrap"><Plus size={16} />{c.newLabel}</Link>
        </div>
      </div>
      <form className="card flex flex-wrap items-center gap-3 p-4">
        <input name="q" defaultValue={sp.q} placeholder={`Search ${c.noun.toLowerCase()} # or ${c.partyLabel.toLowerCase()}…`} className="input w-full sm:max-w-sm" />
        <select name="status" defaultValue={sp.status} className="input w-full sm:w-auto"><option value="">All Payment Status</option>
          <option value="paid">Paid</option><option value="partial">Partially Paid</option><option value="unpaid">Unpaid</option><option value="cancelled">Cancelled</option></select>
        {grouped && <input type="hidden" name="view" value="date" />}
        {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
        <button className="btn-outline w-full sm:w-auto">Filter</button>
      </form>
      <nav aria-label="List view" className="inline-flex gap-1 rounded-xl border bg-white p-1 dark:bg-slate-900">
        <ListViewLink href={c.base + qs(params)} active={!grouped} />
        <ListViewLink href={c.base + qs({ ...params, view: 'date' })} active={grouped} grouped />
      </nav>
      <div className="card overflow-hidden">
        <Suspense key={qs({ ...params, page: sp.page, view: sp.view })} fallback={
          <div role="status" className="space-y-3 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-brand">
              <LoaderCircle size={16} className="animate-spin" />
              Loading {c.title.toLowerCase()}{grouped ? ' by date' : ' table'}…
            </div>
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        }>
          <ListResults kind={kind} sp={sp} />
        </Suspense>
      </div>
    </div>
  )
}

async function ListResults({ kind, sp }: { kind: Kind; sp: DocListParams }) {
  const c = DOC[kind], size = pageSize(sp.size), supabase = await createClient()
  const grouped = sp.view === 'date'
  const params = { q: sp.q, status: sp.status, size: size !== PAGE ? String(size) : undefined }
  let pg = Math.max(Math.floor(Number(sp.page)) || 1, 1)
  let search = ''
  if (sp.q) {
    const s = clean(sp.q)
    const { data: ps } = await supabase.from(c.partyTable).select('id').ilike('name', `%${s}%`).throwOnError()
    const ids = (ps ?? []).map((p) => p.id)
    search = `${c.ref}.ilike.%${s}%${ids.length ? `,${c.partyFk}.in.(${ids.join(',')})` : ''}`
  }

  function documents<C extends string>(columns: C) {
    let query = supabase.from(c.table).select(columns, { count: 'exact' })
      .order(c.dateCol, { ascending: false }).order('id', { ascending: false })
    if (sp.status === 'cancelled') query = query.eq('status', 'cancelled')
    else if (sp.status) query = query.eq('status', 'completed').eq('payment_status', sp.status)
    return search ? query.or(search) : query
  }

  const query = documents(`id,${c.ref},${c.dateCol},created_at,updated_at,status,payment_status,total,paid_amount,${c.partyTable}(name),${c.itemsTable}(quantity)`)
  let rows: any[] = []
  let total = 0
  if (grouped) {
    // Only load timestamps for the index. Fetch joined records for whole days on this page.
    const index = await readAll(documents(`stamp:${c.dateCol}`))
    const days = documentDays(index.data, row => row.stamp, TZ)
    total = days.length
    pg = Math.min(pg, Math.ceil(total / size) || 1)
    const dates = days.slice((pg - 1) * size, pg * size)
    if (dates.length) {
      const newest = dates[0][1][0].stamp
      const oldest = dates.at(-1)![1].at(-1)!.stamp
      rows = (await readAll(query.gte(c.dateCol, oldest).lte(c.dateCol, newest))).data
    }
  } else {
    const result = await query.range((pg - 1) * size, pg * size - 1).throwOnError()
    rows = result.data ?? []
    total = result.count ?? 0
  }
  return (
    <>
      {grouped && rows.length ? (
        <DocumentDays key={qs({ ...params, page: String(pg) })} kind={kind}
          days={documentDays(rows, row => row[c.dateCol], TZ)} />
      ) : <DocumentRows kind={kind} rows={rows} />}
      <Pager page={pg} total={total} size={size} unit={grouped ? 'dates' : undefined}
        params={{ ...params, view: grouped ? 'date' : undefined }} />
    </>
  )
}
