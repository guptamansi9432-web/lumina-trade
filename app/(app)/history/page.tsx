import Link from 'next/link'
import { createClient, requireResults } from '@/lib/supabase/server'
import { money, num, fmtDate, PAGE, pageSize, clean, addDays } from '@/lib/utils'
import { Pager, TypeBadge, Th, Empty } from '@/components/ui'
const TYPES = ['sale', 'purchase', 'stock_in', 'stock_out', 'adjustment', 'sale_return', 'purchase_return', 'opening', 'expense']
type SP = { q?: string; type?: string; product?: string; from?: string; to?: string; page?: string; size?: string }
export default async function History({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams, pg = Math.max(Number(sp.page ?? 1), 1), size = pageSize(sp.size), supabase = await createClient()
  let q = supabase.from('transaction_history').select('*', { count: 'exact' }).order('created_at', { ascending: false })
  if (sp.q) q = q.ilike('txn_no', `%${clean(sp.q)}%`)
  if (sp.type) q = q.eq('type', sp.type)
  if (sp.product) q = q.eq('product_id', sp.product)
  if (sp.from) q = q.gte('created_at', sp.from)
  if (sp.to) q = q.lt('created_at', addDays(sp.to, 1))
  const [{ data, count }, { data: products }] = await Promise.all([q.range((pg - 1) * size, pg * size - 1), supabase.from('products').select('id,name').order('name')]).then(requireResults)
  return (<div className="space-y-4 sm:space-y-6"><h1 className="text-2xl font-bold">History</h1>
    <form className="card grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
      <div><label className="label">Search ID</label><input name="q" defaultValue={sp.q} placeholder="TRX-2026-0001" className="input" /></div>
      <div><label className="label">Transaction Type</label><select name="type" defaultValue={sp.type} className="input"><option value="">All Transactions</option>{TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</select></div>
      <div><label className="label">Product</label><select name="product" defaultValue={sp.product} className="input"><option value="">All Products</option>{products?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div><label className="label">From Date</label><input type="date" name="from" defaultValue={sp.from} className="input" /></div>
      <div><label className="label">To Date</label><input type="date" name="to" defaultValue={sp.to} className="input" /></div>
      {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
      <div className="flex items-end"><button className="btn w-full">Apply</button></div></form>
    <div className="card overflow-hidden">
      <div className="divide-y md:hidden">
        {data?.map((t) => (
          <div key={t.id} className="space-y-1.5 p-4">
            <div className="flex items-start justify-between gap-2">
              <Link className="font-mono text-sm font-semibold text-brand" prefetch={false} href={`/history/${t.id}`}>{t.txn_no}</Link>
              <TypeBadge t={t.type} />
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{t.product_name ?? '—'}</span>
              <span className="font-semibold">{money(t.amount)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.quantity == null ? '—' : `Qty: ${t.quantity > 0 ? '+' : ''}${num(t.quantity)}`}</span>
              <span>{fmtDate(t.created_at)}</span>
            </div>
            {t.description && <div className="text-xs text-slate-600 dark:text-slate-300">{t.description}</div>}
          </div>
        ))}
        {!data?.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
      </div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><Th>Transaction ID</Th><Th>Type</Th><Th>Product</Th><Th right>Qty</Th><Th right>Amount</Th><Th>Date & Time</Th><Th>Description</Th></tr></thead>
        <tbody>{data?.map((t) => <tr key={t.id} className="border-t"><td className="px-4 py-3 font-mono"><Link className="text-brand" prefetch={false} href={`/history/${t.id}`}>{t.txn_no}</Link></td>
          <td className="px-4 py-3"><TypeBadge t={t.type} /></td><td className="px-4 py-3">{t.product_name ?? '—'}</td>
          <td className="px-4 py-3 text-right">{t.quantity == null ? '—' : `${t.quantity > 0 ? '+' : ''}${num(t.quantity)}`}</td><td className="px-4 py-3 text-right">{money(t.amount)}</td>
          <td className="px-4 py-3">{fmtDate(t.created_at)}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{t.description}</td></tr>)}{!data?.length && <Empty cols={7} />}</tbody></table></div>
      <Pager page={pg} total={count ?? 0} size={size} params={sp} /></div></div>)
}
