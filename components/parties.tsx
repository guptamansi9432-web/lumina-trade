import Statement from './Statement'
import Link from 'next/link'
import { Eye, Pencil, Trash2, Plus } from 'lucide-react'
import { notFound } from 'next/navigation'
import { createClient, readAll, requireResults } from '@/lib/supabase/server'
import { PARTY, type PartyKind } from '@/lib/docs'
import { money, fmtDate, PAGE, pageSize, clean } from '@/lib/utils'
import { Pager, StatusBadge, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import AdvanceForm from '@/components/AdvanceForm'
import PartyForm from '@/components/PartyForm'
import { deleteParty } from '@/app/(app)/party-actions'

export async function PartyList({ kind, sp }: { kind: PartyKind; sp: { q?: string; page?: string; size?: string } }) {
  const c = PARTY[kind], pg = Math.max(Number(sp.page ?? 1), 1), size = pageSize(sp.size), supabase = await createClient()
  let q = supabase.from(kind).select('*', { count: 'exact' }).is('deleted_at', null).order('name')
  if (sp.q) { const s = clean(sp.q); q = q.or(`name.ilike.%${s}%,mobile.ilike.%${s}%,email.ilike.%${s}%`) }
  const { data, count } = await q.range((pg - 1) * size, pg * size - 1).throwOnError()
  const ids = (data ?? []).map((p) => p.id)
  const { data: docs } = ids.length ? await readAll(supabase.from(c.docTable).select(`${c.fk}, total, paid_amount`, { count: 'exact' }).eq('status', 'completed').in(c.fk, ids).order('id')) : { data: [] }
  const out: Record<string, number> = {}
  ;(docs as any[] ?? []).forEach((d) => { out[d[c.fk]] = (out[d[c.fk]] ?? 0) + Number(d.total) - Number(d.paid_amount) })
  return (<div className="space-y-4 sm:space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{c.label}s</h1>
      <Link href={`${c.base}/new`} className="btn w-full sm:w-auto"><Plus size={16} />Add {c.label}</Link>
    </div>
    <form className="card flex flex-wrap gap-3 p-4">
      <input name="q" defaultValue={sp.q} placeholder={`Search ${c.label.toLowerCase()}s…`} className="input w-full sm:max-w-sm" />
      {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
      <button className="btn-outline w-full sm:w-auto">Search</button>
    </form>
    <div className="card overflow-hidden">
      <div className="divide-y md:hidden">
        {data?.map((p) => (
          <div key={p.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold">{p.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{[p.mobile, p.email].filter(Boolean).join(' · ') || 'No contact details'}</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Outstanding</div>
                <div className="text-sm font-semibold">{money(out[p.id] ?? 0)}</div>
                {kind === 'customers' && Number(p.advance_balance ?? 0) > 0 && (
                  <div className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Adv: {money(p.advance_balance)}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Link href={`${c.base}/${p.id}`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Eye size={14} />View</Link>
              <Link href={`${c.base}/${p.id}/edit`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>
              <ActionButton action={deleteParty} fields={{ kind, id: p.id }} confirm={`Delete ${p.name}?`} label="Delete" className="btn-outline px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"><Trash2 size={14} />Delete</ActionButton>
            </div>
          </div>
        ))}
        {!data?.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
      </div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><Th>Name</Th><Th>Mobile</Th><Th>Email</Th>{kind === 'customers' && <Th right>Advance</Th>}<Th right>Outstanding</Th><Th>Actions</Th></tr></thead>
        <tbody>{data?.map((p) => <tr key={p.id} className="border-t"><td className="px-4 py-3 font-medium">{p.name}</td><td className="px-4 py-3">{p.mobile ?? '—'}</td><td className="px-4 py-3">{p.email ?? '—'}</td>
          {kind === 'customers' && <td className="px-4 py-3 text-right font-medium text-emerald-700 dark:text-emerald-400">{money(p.advance_balance ?? 0)}</td>}
          <td className="px-4 py-3 text-right">{money(out[p.id] ?? 0)}</td>
          <td className="flex gap-3 px-4 py-3"><Link href={`${c.base}/${p.id}`} prefetch={false} aria-label="View"><Eye size={16} /></Link><Link href={`${c.base}/${p.id}/edit`} prefetch={false} aria-label="Edit"><Pencil size={16} /></Link>
            <ActionButton action={deleteParty} fields={{ kind, id: p.id }} confirm={`Delete ${p.name}?`} label="Delete"><Trash2 size={16} /></ActionButton></td></tr>)}
          {!data?.length && <Empty cols={kind === 'customers' ? 6 : 5} />}</tbody></table></div>
      <Pager page={pg} total={count ?? 0} size={size} params={{ q: sp.q, size: size !== PAGE ? String(size) : undefined }} /></div></div>)
}
export async function PartyDetail({ kind, id }: { kind: PartyKind; id: string }) {
  const c = PARTY[kind], supabase = await createClient()
  const { data: p } = await supabase.from(kind).select('*').eq('id', id).is('deleted_at', null).maybeSingle().throwOnError()
  if (!p) notFound()
  const [{ data: docs }, { data: advs }] = await Promise.all([
    readAll(supabase.from(c.docTable).select('*', { count: 'exact' }).eq(c.fk, id).order(c.dateCol, { ascending: false }).order('id')),
    kind === 'customers'
      ? supabase.from('customer_advances').select('*, sales(invoice_no)').eq('customer_id', id).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as any[] }),
  ]).then(requireResults)
  const rows: any[] = docs ?? [], out = rows.filter((r) => r.status === 'completed').reduce((s, r) => s + r.total - r.paid_amount, 0)
  const advRows: any[] = advs ?? []
  return (<div className="space-y-6"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><Link href={c.base} className="text-sm text-brand">← Back</Link><h1 className="text-2xl font-bold">{p.name}</h1>
    <p className="text-sm text-slate-500 dark:text-slate-400">{[p.mobile, p.email, p.address].filter(Boolean).join(' · ')}</p></div>
    <div className="flex flex-wrap gap-3">
      {kind === 'customers' && (
        <div className="card px-5 py-3 sm:text-right">
          <div className="text-xs text-slate-500 dark:text-slate-400">Advance Balance</div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{money(p.advance_balance ?? 0)}</div>
        </div>
      )}
      <div className="card px-5 py-3 sm:text-right"><div className="text-xs text-slate-500 dark:text-slate-400">Outstanding</div><div className="text-2xl font-bold">{money(out)}</div></div>
    </div></div>
    <Statement kind={kind} id={id} name={p.name} mobile={p.mobile} />
    {kind === 'customers' && <AdvanceForm customerId={id} />}
    <div className="card overflow-hidden">
      <div className="divide-y md:hidden">
        {rows.map((r) => (
          <div key={r.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link className="font-mono text-sm font-semibold text-brand" href={`${c.docBase}/${r.id}`}>{r[c.ref]}</Link>
                <div className="text-xs text-slate-500 dark:text-slate-400">{fmtDate(r[c.dateCol])}</div>
              </div>
              <StatusBadge s={r.status === 'cancelled' ? 'cancelled' : r.payment_status} />
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
              <div><div className="text-slate-500 dark:text-slate-400">Total</div><div className="font-semibold">{money(r.total)}</div></div>
              <div><div className="text-slate-500 dark:text-slate-400">Paid</div><div className="font-semibold">{money(r.paid_amount)}</div></div>
              <div><div className="text-slate-500 dark:text-slate-400">Due</div><div className="font-semibold">{money(r.status === 'cancelled' ? 0 : r.total - r.paid_amount)}</div></div>
            </div>
          </div>
        ))}
        {!rows.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">No history yet</div>}
      </div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><Th>{kind === 'customers' ? 'Invoice' : 'Purchase'} #</Th><Th>Date</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Status</Th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-t"><td className="px-4 py-3 font-mono"><Link className="text-brand" href={`${c.docBase}/${r.id}`}>{r[c.ref]}</Link></td><td className="px-4 py-3">{fmtDate(r[c.dateCol])}</td>
          <td className="px-4 py-3 text-right">{money(r.total)}</td><td className="px-4 py-3 text-right">{money(r.paid_amount)}</td><td className="px-4 py-3 text-right">{money(r.status === 'cancelled' ? 0 : r.total - r.paid_amount)}</td>
          <td className="px-4 py-3"><StatusBadge s={r.status === 'cancelled' ? 'cancelled' : r.payment_status} /></td></tr>)}{!rows.length && <Empty cols={6} text="No history yet" />}</tbody></table></div></div>
    {kind === 'customers' && !!advRows.length && (
      <div className="card overflow-hidden">
        <div className="border-b px-4 py-3 font-semibold">Advance History</div>
        <div className="divide-y md:hidden">
          {advRows.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 p-4 text-sm">
              <div>
                <div className="font-medium capitalize">{a.txn_type}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {fmtDate(a.created_at)}{a.method ? ` · ${a.method.replace('_', ' ')}` : ''}{a.sales?.invoice_no ? ` · ${a.sales.invoice_no}` : ''}
                </div>
                {a.notes && <div className="text-xs text-slate-500 dark:text-slate-400">{a.notes}</div>}
              </div>
              <div className={`font-semibold ${a.txn_type === 'deposit' || a.txn_type === 'reversal' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                {a.txn_type === 'deposit' || a.txn_type === 'reversal' ? '+' : '-'}{money(a.amount)}
              </div>
            </div>
          ))}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr><Th>Date</Th><Th>Type</Th><Th>Method</Th><Th>Notes</Th><Th right>Amount</Th></tr>
            </thead>
            <tbody>
              {advRows.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-4 py-3">{fmtDate(a.created_at)}</td>
                  <td className="px-4 py-3 capitalize">{a.txn_type}</td>
                  <td className="px-4 py-3 capitalize">{a.method ? a.method.replace('_', ' ') : '—'}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {a.sales?.invoice_no ? <Link href={`/sales/${a.sale_id}`} className="font-mono text-brand mr-2">{a.sales.invoice_no}</Link> : null}
                    {a.notes ?? '—'}
                  </td>
                  <td className={`px-4 py-3 text-right font-medium ${a.txn_type === 'deposit' || a.txn_type === 'reversal' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {a.txn_type === 'deposit' || a.txn_type === 'reversal' ? '+' : '-'}{money(a.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )}
    </div>)
}
export async function PartyEdit({ kind, id }: { kind: PartyKind; id: string }) {
  const { data: p } = await (await createClient()).from(kind).select('*').eq('id', id).is('deleted_at', null).maybeSingle().throwOnError()
  if (!p) notFound()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Edit {PARTY[kind].label}</h1><PartyForm kind={kind} party={p} /></div>
}
