import Link from 'next/link'
import { Pencil, Trash2, Plus, Calendar, CalendarDays, Wallet } from 'lucide-react'
import { createClient, readAll, requireResults } from '@/lib/supabase/server'
import { money, PAGE, pageSize, clean, todayStr } from '@/lib/utils'
import { Pager, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import { cancelExpense } from './actions'
export default async function Expenses({ searchParams }: { searchParams: Promise<{ q?: string; date?: string; category?: string; page?: string; size?: string }> }) {
  const sp = await searchParams, pg = Math.max(Number(sp.page ?? 1), 1), size = pageSize(sp.size), supabase = await createClient(), today = todayStr(), month = today.slice(0, 7) + '-01'
  let q = supabase.from('expenses').select('*, expense_categories(name)', { count: 'exact' }).eq('status', 'active').order('expense_date', { ascending: false }).order('expense_time', { ascending: false })
  if (sp.q) { const s = clean(sp.q); const { data: cs } = await supabase.from('expense_categories').select('id').ilike('name', `%${s}%`).throwOnError(); const ids = (cs ?? []).map((c) => c.id)
    q = q.or(`name.ilike.%${s}%${ids.length ? `,category_id.in.(${ids.join(',')})` : ''}`) }
  if (sp.date) q = q.eq('expense_date', sp.date)
  if (sp.category) q = q.eq('category_id', sp.category)
  const [{ data, count }, { data: all }, { data: cats }] = await Promise.all([q.range((pg - 1) * size, pg * size - 1),
    readAll(supabase.from('expenses').select('amount, expense_date', { count: 'exact' }).eq('status', 'active').order('id')), supabase.from('expense_categories').select('id,name').order('name')]).then(requireResults)
  const sum = (f: (d: string) => boolean) => (all ?? []).filter((e) => f(e.expense_date)).reduce((s, e) => s + Number(e.amount), 0)
  const cards = [["Today's Expenses", sum((d) => d === today), Calendar], ['This Month', sum((d) => d >= month && d <= today), CalendarDays], ['All Time', sum(() => true), Wallet]] as const
  return (<div className="space-y-4 sm:space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Expenses</h1>
      <Link href="/expenses/new" className="btn w-full sm:w-auto"><Plus size={16} />Add Expense</Link>
    </div>
    <div className="grid gap-4 sm:grid-cols-3">{cards.map(([k, v, I]) => <div key={k} className="card flex items-center justify-between p-5"><div><div className="text-sm text-slate-500 dark:text-slate-400">{k}</div><div className="mt-1 text-3xl font-bold">{money(v)}</div></div><I className="text-brand" /></div>)}</div>
    <form className="card flex flex-wrap items-center gap-3 p-4"><input name="q" defaultValue={sp.q} placeholder="Search expense name or category…" className="input w-full sm:max-w-sm" />
      <select name="category" defaultValue={sp.category} className="input w-full sm:w-auto"><option value="">All Categories</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input type="date" name="date" defaultValue={sp.date} className="input w-full sm:w-auto" />{size !== PAGE && <input type="hidden" name="size" value={String(size)} />}<button className="btn-outline w-full sm:w-auto">Filter</button></form>
    <div className="card overflow-hidden">
      <div className="divide-y md:hidden">
        {data?.map((e: any) => (
          <div key={e.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link href={`/expenses/${e.id}`} prefetch={false} className="font-semibold text-brand">{e.name}</Link>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{e.expense_date} · {String(e.expense_time).slice(0, 5)}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{money(e.amount)}</div>
                <span className="badge mt-1 bg-slate-100 dark:bg-slate-800 dark:text-slate-200">{e.expense_categories?.name ?? '—'}</span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Link href={`/expenses/${e.id}/edit`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>
              <ActionButton action={cancelExpense} fields={{ id: e.id }} confirm="Cancel this expense?" label="Delete" className="btn-outline px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"><Trash2 size={14} />Delete</ActionButton>
            </div>
          </div>
        ))}
        {!data?.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
      </div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><Th>Expense Name</Th><Th>Category</Th><Th right>Amount</Th><Th>Date & Time</Th><Th>Actions</Th></tr></thead>
        <tbody>{data?.map((e: any) => <tr key={e.id} className="border-t"><td className="px-4 py-3"><Link href={`/expenses/${e.id}`} prefetch={false} className="font-medium text-brand">{e.name}</Link></td>
          <td className="px-4 py-3"><span className="badge bg-slate-100 dark:bg-slate-800 dark:text-slate-200">{e.expense_categories?.name ?? '—'}</span></td><td className="px-4 py-3 text-right">{money(e.amount)}</td>
          <td className="px-4 py-3">{e.expense_date} · {String(e.expense_time).slice(0, 5)}</td>
          <td className="flex gap-3 px-4 py-3"><Link href={`/expenses/${e.id}/edit`} prefetch={false} aria-label="Edit"><Pencil size={16} /></Link>
            <ActionButton action={cancelExpense} fields={{ id: e.id }} confirm="Cancel this expense?" label="Delete"><Trash2 size={16} /></ActionButton></td></tr>)}{!data?.length && <Empty cols={5} />}</tbody></table></div>
      <Pager page={pg} total={count ?? 0} size={size} params={sp} /></div></div>)
}
