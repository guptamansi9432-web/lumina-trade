import Link from 'next/link'
import { Plus, FileText, Pencil, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { money, num, fmtDate, PAGE, clean } from '@/lib/utils'
import { StatusBadge, Pager, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import { cancelDoc } from '@/app/(app)/doc-actions'

export default async function DocList({ kind, sp }: { kind: Kind; sp: { q?: string; status?: string; page?: string } }) {
  const c = DOC[kind], pg = Math.max(Number(sp.page ?? 1), 1), supabase = await createClient()
  let query = supabase.from(c.table).select(`*, ${c.partyTable}(name), ${c.itemsTable}(quantity)`, { count: 'exact' }).order(c.dateCol, { ascending: false })
  if (sp.status === 'cancelled') query = query.eq('status', 'cancelled')
  else if (sp.status) query = query.eq('status', 'completed').eq('payment_status', sp.status)
  if (sp.q) {
    const s = clean(sp.q)
    const { data: ps } = await supabase.from(c.partyTable).select('id').ilike('name', `%${s}%`)
    const ids = (ps ?? []).map((p) => p.id)
    query = query.or(`${c.ref}.ilike.%${s}%${ids.length ? `,${c.partyFk}.in.(${ids.join(',')})` : ''}`)
  }
  const { data, count } = await query.range((pg - 1) * PAGE, pg * PAGE - 1)
  const rows: any[] = data ?? []
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{c.title}</h1>
      <form className="card flex flex-wrap items-center gap-3 p-4">
        <input name="q" defaultValue={sp.q} placeholder={`Search ${c.noun.toLowerCase()} # or ${c.partyLabel.toLowerCase()}…`} className="input max-w-sm" />
        <select name="status" defaultValue={sp.status} className="input w-auto"><option value="">All Payment Status</option>
          <option value="paid">Paid</option><option value="partial">Partially Paid</option><option value="unpaid">Unpaid</option><option value="cancelled">Cancelled</option></select>
        <button className="btn-outline">Filter</button>
        <Link href={`${c.base}/new`} className="btn ml-auto"><Plus size={16} />{c.newLabel}</Link>
      </form>
      <div className="card overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>
        <Th>{c.noun} #</Th><Th>{c.partyLabel}</Th><Th right>Items</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Status</Th><Th>Date</Th><Th>Actions</Th></tr></thead>
        <tbody>{rows.map((r) => {
          const cancelled = r.status === 'cancelled', out = cancelled ? 0 : r.total - r.paid_amount
          return (<tr key={r.id} className={`border-t ${cancelled ? 'text-slate-400 dark:text-slate-500' : ''}`}>
            <td className="px-4 py-3 font-mono"><Link href={`${c.base}/${r.id}`} className="text-brand">{r[c.ref]}</Link></td>
            <td className="px-4 py-3">{r[c.partyTable]?.name ?? (kind === 'sale' ? 'Walk-in' : '—')}</td>
            <td className="px-4 py-3 text-right">{num(r[c.itemsTable].reduce((s: number, i: any) => s + Number(i.quantity), 0))}</td>
            <td className="px-4 py-3 text-right">{money(r.total)}</td><td className="px-4 py-3 text-right">{money(r.paid_amount)}</td>
            <td className="px-4 py-3 text-right">{money(out)}</td>
            <td className="px-4 py-3"><StatusBadge s={cancelled ? 'cancelled' : r.payment_status} /></td>
            <td className="px-4 py-3">{fmtDate(r[c.dateCol])}</td>
            <td className="flex gap-3 px-4 py-3"><Link href={`${c.base}/${r.id}`} aria-label="View"><FileText size={16} /></Link>
              {!cancelled && <Link href={`${c.base}/${r.id}/edit`} aria-label="Edit" title="Edit"><Pencil size={16} /></Link>}
              {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id: r.id }} confirm={`Cancel ${r[c.ref]}? Stock will be reversed.`} label="Cancel"><XCircle size={16} /></ActionButton>}</td></tr>)})}
          {!rows.length && <Empty cols={9} />}</tbody></table>
        <Pager page={pg} total={count ?? 0} size={PAGE} params={{ q: sp.q, status: sp.status }} /></div>
    </div>
  )
}
