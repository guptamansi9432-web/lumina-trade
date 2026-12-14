import Link from 'next/link'
import { ScanLine, Plus, FileText, Pencil, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { money, num, fmtDate, PAGE, pageSize, clean } from '@/lib/utils'
import { StatusBadge, Pager, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import { cancelDoc } from '@/app/(app)/doc-actions'

export default async function DocList({ kind, sp }: { kind: Kind; sp: { q?: string; status?: string; page?: string; size?: string } }) {
  const c = DOC[kind], pg = Math.max(Number(sp.page ?? 1), 1), size = pageSize(sp.size), supabase = await createClient()
  let query = supabase.from(c.table).select(`*, ${c.partyTable}(name), ${c.itemsTable}(quantity)`, { count: 'exact' }).order(c.dateCol, { ascending: false })
  if (sp.status === 'cancelled') query = query.eq('status', 'cancelled')
  else if (sp.status) query = query.eq('status', 'completed').eq('payment_status', sp.status)
  if (sp.q) {
    const s = clean(sp.q)
    const { data: ps } = await supabase.from(c.partyTable).select('id').ilike('name', `%${s}%`).throwOnError()
    const ids = (ps ?? []).map((p) => p.id)
    query = query.or(`${c.ref}.ilike.%${s}%${ids.length ? `,${c.partyFk}.in.(${ids.join(',')})` : ''}`)
  }
  const { data, count } = await query.range((pg - 1) * size, pg * size - 1).throwOnError()
  const rows: any[] = data ?? []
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
        {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
        <button className="btn-outline w-full sm:w-auto">Filter</button>
      </form>
      <div className="card overflow-hidden">
        <div className="divide-y md:hidden">
          {rows.map((r) => {
            const cancelled = r.status === 'cancelled', out = cancelled ? 0 : r.total - r.paid_amount
            const qtyTotal = r[c.itemsTable].reduce((s: number, i: any) => s + Number(i.quantity), 0)
            return (
              <div key={r.id} className={`space-y-2.5 p-4 ${cancelled ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`${c.base}/${r.id}`} prefetch={false} className="font-mono text-sm font-semibold text-brand">{r[c.ref]}</Link>
                    <div className="text-sm font-medium">{r[c.partyTable]?.name ?? (kind === 'sale' ? 'Walk-in' : '—')}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {c.noun} Date: {fmtDate(r[c.dateCol])} · {num(qtyTotal)} items
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {r.updated_at ? 'Updated' : 'Entered'}: {fmtDate(r.updated_at ?? r.created_at)}
                    </div>
                  </div>
                  <StatusBadge s={cancelled ? 'cancelled' : r.payment_status} />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                  <div><div className="text-slate-500 dark:text-slate-400">Total</div><div className="font-semibold">{money(r.total)}</div></div>
                  <div><div className="text-slate-500 dark:text-slate-400">Paid</div><div className="font-semibold">{money(r.paid_amount)}</div></div>
                  <div><div className="text-slate-500 dark:text-slate-400">Due</div><div className="font-semibold">{money(out)}</div></div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Link href={`${c.base}/${r.id}`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><FileText size={14} />View</Link>
                  {!cancelled && <Link href={`${c.base}/${r.id}/edit`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>}
                  {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id: r.id }} confirm={`Cancel ${r[c.ref]}? Stock will be reversed.`} label="Cancel" className="btn-outline px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"><XCircle size={14} />Cancel</ActionButton>}
                </div>
              </div>
            )
          })}
          {!rows.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>
            <Th>{c.noun} #</Th><Th>{c.partyLabel}</Th><Th right>Items</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Status</Th><Th>{c.noun} Date</Th><Th>Entry / Updated</Th><Th>Actions</Th></tr></thead>
            <tbody>{rows.map((r) => {
              const cancelled = r.status === 'cancelled', out = cancelled ? 0 : r.total - r.paid_amount
              return (<tr key={r.id} className={`border-t ${cancelled ? 'text-slate-400 dark:text-slate-500' : ''}`}>
                <td className="px-4 py-3 font-mono"><Link href={`${c.base}/${r.id}`} prefetch={false} className="text-brand">{r[c.ref]}</Link></td>
                <td className="px-4 py-3">{r[c.partyTable]?.name ?? (kind === 'sale' ? 'Walk-in' : '—')}</td>
                <td className="px-4 py-3 text-right">{num(r[c.itemsTable].reduce((s: number, i: any) => s + Number(i.quantity), 0))}</td>
                <td className="px-4 py-3 text-right">{money(r.total)}</td><td className="px-4 py-3 text-right">{money(r.paid_amount)}</td>
                <td className="px-4 py-3 text-right">{money(out)}</td>
                <td className="px-4 py-3"><StatusBadge s={cancelled ? 'cancelled' : r.payment_status} /></td>
                <td className="px-4 py-3">{fmtDate(r[c.dateCol])}</td>
                <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  <div>{fmtDate(r.updated_at ?? r.created_at)}</div>
                  {r.updated_at && <span className="text-[10px] font-medium text-brand">Updated</span>}
                </td>
                <td className="flex gap-3 px-4 py-3"><Link href={`${c.base}/${r.id}`} prefetch={false} aria-label="View"><FileText size={16} /></Link>
                  {!cancelled && <Link href={`${c.base}/${r.id}/edit`} prefetch={false} aria-label="Edit" title="Edit"><Pencil size={16} /></Link>}
                  {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id: r.id }} confirm={`Cancel ${r[c.ref]}? Stock will be reversed.`} label="Cancel"><XCircle size={16} /></ActionButton>}</td></tr>)})}
              {!rows.length && <Empty cols={10} />}</tbody></table>
        </div>
        <Pager page={pg} total={count ?? 0} size={size} params={{ q: sp.q, status: sp.status, size: size !== PAGE ? String(size) : undefined }} />
      </div>
    </div>
  )
}
