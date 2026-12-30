import BarcodeLabels from '@/components/BarcodeLabels'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readAll, requireResults, createClient } from '@/lib/supabase/server'
import { money, num, fmtDate, safeReturn } from '@/lib/utils'
import AdjustForm from '@/components/AdjustForm'
import { TypeBadge } from '@/components/ui'
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const [{ id }, { returnTo }, supabase] = await Promise.all([params, searchParams, createClient()])
  const backHref = safeReturn(returnTo, '/stock')
  const [{ data: p }, { data: mv }] = await Promise.all([supabase.from('products').select('*, categories(name)').eq('id', id).maybeSingle(),
    readAll(supabase.from('stock_movements').select('*', { count: 'exact' }).eq('product_id', id).order('created_at', { ascending: false }).order('id'))]).then(requireResults)
  if (!p) notFound()
  const m = mv ?? [], sumOf = (t: string[], sign = 1) => m.filter((x) => t.includes(x.movement_type)).reduce((s, x) => s + sign * Number(x.quantity_change), 0)
  const groups: [string, string[]][] = [['Purchase History', ['purchase', 'purchase_return']], ['Sales History', ['sale', 'sale_return']], ['Stock Adjustment History', ['opening', 'stock_in', 'stock_out', 'adjustment']]]
  const cards = [['Total Purchased', sumOf(['purchase', 'purchase_return'])], ['Total Sold', sumOf(['sale', 'sale_return'], -1)], ['Available', Number(p.current_stock)]]
  return (<div className="space-y-6"><Link href={backHref} className="text-sm text-brand">← Back to Stock</Link>
    <div><h1 className="text-2xl font-bold">{p.name}</h1><p className="text-sm text-slate-500 dark:text-slate-400"><span className="font-mono">{p.sku}</span> · {(p as any).categories?.name ?? 'Uncategorized'} · Buy {money(p.purchase_price)} · Sell {money(p.selling_price)}</p></div>
    <div className="grid gap-4 sm:grid-cols-3">{cards.map(([k, v]) => <div key={k as string} className="card p-5"><div className="text-sm text-slate-500 dark:text-slate-400">{k}</div><div className="mt-2 text-3xl font-bold">{num(v as number)} <span className="text-base font-normal">{p.unit}</span></div></div>)}</div>
    {p.barcode && <BarcodeLabels code={p.barcode} name={p.name} />}
    <AdjustForm id={id} />
    {groups.map(([title, types]) => <div key={title} className="card overflow-x-auto"><div className="p-4 font-bold">{title}</div><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>{['Txn', 'Type', 'Qty', 'Before → After', 'Amount', 'Date', 'Description'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
      <tbody>{m.filter((x) => types.includes(x.movement_type)).map((x) => <tr key={x.id} className="border-t"><td className="px-4 py-2 font-mono">{x.txn_no}</td><td className="px-4 py-2"><TypeBadge t={x.movement_type} /></td>
        <td className="px-4 py-2">{x.quantity_change > 0 ? '+' : ''}{num(x.quantity_change)}</td><td className="px-4 py-2">{num(x.previous_stock)} → {num(x.updated_stock)}</td><td className="px-4 py-2">{money(x.amount)}</td><td className="px-4 py-2">{fmtDate(x.created_at)}</td><td className="px-4 py-2">{x.description}</td></tr>)}
        {!m.some((x) => types.includes(x.movement_type)) && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">No records</td></tr>}</tbody></table></div>)}</div>)
}
