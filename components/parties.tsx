import Link from 'next/link'
import { Eye, Pencil, Trash2, Plus } from 'lucide-react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PARTY, type PartyKind } from '@/lib/docs'
import { money, fmtDate, PAGE, clean } from '@/lib/utils'
import { Pager, StatusBadge, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import PartyForm from '@/components/PartyForm'
import { deleteParty } from '@/app/(app)/party-actions'

export async function PartyList({ kind, sp }: { kind: PartyKind; sp: { q?: string; page?: string } }) {
  const c = PARTY[kind], pg = Math.max(Number(sp.page ?? 1), 1), supabase = await createClient()
  let q = supabase.from(kind).select('*', { count: 'exact' }).is('deleted_at', null).order('name')
  if (sp.q) { const s = clean(sp.q); q = q.or(`name.ilike.%${s}%,mobile.ilike.%${s}%,email.ilike.%${s}%`) }
  const { data, count } = await q.range((pg - 1) * PAGE, pg * PAGE - 1)
  const ids = (data ?? []).map((p) => p.id)
  const { data: docs } = ids.length ? await supabase.from(c.docTable).select(`${c.fk}, total, paid_amount`).eq('status', 'completed').in(c.fk, ids) : { data: [] }
  const out: Record<string, number> = {}
  ;(docs as any[] ?? []).forEach((d) => { out[d[c.fk]] = (out[d[c.fk]] ?? 0) + Number(d.total) - Number(d.paid_amount) })
  return (<div className="space-y-4 sm:space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{c.label}s</h1>
      <Link href={`${c.base}/new`} className="btn w-full sm:w-auto"><Plus size={16} />Add {c.label}</Link>
    </div>
    <form className="card flex flex-wrap gap-3 p-4">
      <input name="q" defaultValue={sp.q} placeholder={`Search ${c.label.toLowerCase()}s…`} className="input w-full sm:max-w-sm" />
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
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Link href={`${c.base}/${p.id}`} className="btn-outline px-2.5 py-1.5 text-xs"><Eye size={14} />View</Link>
              <Link href={`${c.base}/${p.id}/edit`} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>
              <ActionButton action={deleteParty} fields={{ kind, id: p.id }} confirm={`Delete ${p.name}?`} label="Delete" className="btn-outline px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"><Trash2 size={14} />Delete</ActionButton>
            </div>
          </div>
        ))}
        {!data?.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
      </div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><Th>Name</Th><Th>Mobile</Th><Th>Email</Th><Th right>Outstanding</Th><Th>Actions</Th></tr></thead>
        <tbody>{data?.map((p) => <tr key={p.id} className="border-t"><td className="px-4 py-3 font-medium">{p.name}</td><td className="px-4 py-3">{p.mobile ?? '—'}</td><td className="px-4 py-3">{p.email ?? '—'}</td>
          <td className="px-4 py-3 text-right">{money(out[p.id] ?? 0)}</td>
          <td className="flex gap-3 px-4 py-3"><Link href={`${c.base}/${p.id}`} aria-label="View"><Eye size={16} /></Link><Link href={`${c.base}/${p.id}/edit`} aria-label="Edit"><Pencil size={16} /></Link>
            <ActionButton action={deleteParty} fields={{ kind, id: p.id }} confirm={`Delete ${p.name}?`} label="Delete"><Trash2 size={16} /></ActionButton></td></tr>)}
          {!data?.length && <Empty cols={5} />}</tbody></table></div>
      <Pager page={pg} total={count ?? 0} size={PAGE} params={{ q: sp.q }} /></div></div>)
}
export async function PartyDetail({ kind, id }: { kind: PartyKind; id: string }) {
  const c = PARTY[kind], supabase = await createClient()
  const { data: p } = await supabase.from(kind).select('*').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!p) notFound()
  const { data: docs } = await supabase.from(c.docTable).select('*').eq(c.fk, id).order(c.dateCol, { ascending: false })
  const rows: any[] = docs ?? [], out = rows.filter((r) => r.status === 'completed').reduce((s, r) => s + r.total - r.paid_amount, 0)
  return (<div className="space-y-6"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><Link href={c.base} className="text-sm text-brand">← Back</Link><h1 className="text-2xl font-bold">{p.name}</h1>
    <p className="text-sm text-slate-500 dark:text-slate-400">{[p.mobile, p.email, p.address].filter(Boolean).join(' · ')}</p></div>
    <div className="card px-5 py-3 sm:text-right"><div className="text-xs text-slate-500 dark:text-slate-400">Outstanding</div><div className="text-2xl font-bold">{money(out)}</div></div></div>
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
          <td className="px-4 py-3"><StatusBadge s={r.status === 'cancelled' ? 'cancelled' : r.payment_status} /></td></tr>)}{!rows.length && <Empty cols={6} text="No history yet" />}</tbody></table></div></div></div>)
}
export async function PartyEdit({ kind, id }: { kind: PartyKind; id: string }) {
  const { data: p } = await (await createClient()).from(kind).select('*').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!p) notFound()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Edit {PARTY[kind].label}</h1><PartyForm kind={kind} party={p} /></div>
}
