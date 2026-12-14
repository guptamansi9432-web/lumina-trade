import Link from 'next/link'
import { createClient, readAll } from '@/lib/supabase/server'
import { validPeriod, money, moneyPlain, todayStr, addDays, TZ } from '@/lib/utils'
import ExportButtons from '@/components/ExportButtons'
import type { Cell } from '@/lib/export'

const TYPES: Record<string, string> = { daily: 'Daily Sales Report', product_profit: 'Gross profit by product', category_profit: 'Gross profit by category', monthly: 'Monthly Sales Report', yearly: 'Yearly Sales Report', purchases: 'Purchase Report', stock: 'Stock Report',
  low: 'Low Stock Report', expenses: 'Expense Report', cust: 'Customer Outstanding Report', supp: 'Supplier Outstanding Report' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })

export default async function Reports({ searchParams }: { searchParams: Promise<{ type?: string; from?: string; to?: string }> }) {
  const sp = await searchParams, type = sp.type && Object.hasOwn(TYPES, sp.type) ? sp.type : 'daily', today = todayStr()
  const from = sp.from || addDays(today, -29), to = sp.to || today, supabase = await createClient()
  if (!validPeriod(from, to)) return <Link href="/reports">Invalid dates. Reset date range</Link>
  let head: string[] = [], rows: Cell[][] = [], total: [string, string][] = []
  const group = async (len: number) => {
    const { data } = await readAll(supabase.from('sales').select('sale_date,total,discount,tax,paid_amount', { count: 'exact' }).eq('status', 'completed').gte('sale_date', `${addDays(from, -1)}T00:00:00Z`).lt('sale_date', `${addDays(to, 2)}T00:00:00Z`).order('id'))
    const m = new Map<string, { n: number; t: number; d: number; p: number }>()
    ;(data ?? []).forEach((s) => { const d = day(s.sale_date); if (d < from || d > to) return; const k = d.slice(0, len), v = m.get(k) ?? { n: 0, t: 0, d: 0, p: 0 }; v.n++; v.t += +s.total; v.d += +s.discount; v.p += +s.paid_amount; m.set(k, v) })
    head = ['Period', 'Invoices', 'Discounts', 'Total Sales', 'Collected']; rows = [...m.entries()].sort().map(([k, v]) => [k, v.n, moneyPlain(v.d), moneyPlain(v.t), moneyPlain(v.p)])
    total = [['Total', moneyPlain([...m.values()].reduce((s, v) => s + v.t, 0))]]
  }
  if (type === 'daily') await group(10); else if (type === 'monthly') await group(7); else if (type === 'yearly') await group(4)
  else if (type === 'product_profit' || type === 'category_profit') {
    const category = type === 'category_profit'
    const {data} = await readAll<{label:string;sku:string;quantity:number;revenue:number;cost:number;profit:number}>(supabase.rpc('margin_report', {
      p_from:from,p_to:to,p_tz:TZ,p_category:category,
    }, {count:'exact'}))
    head = [category ? 'Category' : 'Product', ...(category ? [] : ['SKU','Quantity']), 'Net sales', 'Cost', 'Gross profit']
    rows = data.map(r => [r.label,...(category ? [] : [r.sku,r.quantity]),moneyPlain(r.revenue),moneyPlain(r.cost),moneyPlain(r.profit)])
    total = [['Gross profit',moneyPlain(data.reduce((sum,r) => sum+Number(r.profit),0))]]
  }
  else if (type === 'purchases') {
    const { data: purchases } = await readAll(supabase.from('purchases').select('ref_no,total,paid_amount,payment_status,purchase_date,suppliers(name)', { count: 'exact' }).eq('status', 'completed').gte('purchase_date', `${addDays(from,-1)}T00:00:00Z`).lt('purchase_date', `${addDays(to, 2)}T00:00:00Z`).order('purchase_date', { ascending: false }).order('id'))
    const data = purchases.filter((p) => day(p.purchase_date) >= from && day(p.purchase_date) <= to)
    head = ['Ref', 'Supplier', 'Date', 'Total', 'Paid', 'Outstanding', 'Status']
    rows = (data ?? []).map((p: any) => [p.ref_no, p.suppliers?.name ?? '—', day(p.purchase_date), moneyPlain(p.total), moneyPlain(p.paid_amount), moneyPlain(p.total - p.paid_amount), p.payment_status])
    total = [['Total', moneyPlain((data ?? []).reduce((s, p) => s + +p.total, 0))]]
  } else if (type === 'stock' || type === 'low') {
    let q = supabase.from('products').select('name,sku,unit,current_stock,min_stock,purchase_price,selling_price,stock_status, categories(name)', { count: 'exact' }).is('deleted_at', null).order('name')
    if (type === 'low') q = q.in('stock_status', ['low', 'out'])
    const { data } = await readAll(q.order('id'))
    head = ['Product', 'SKU', 'Category', 'Stock', 'Min', 'Unit cost', 'Stock value', 'Status']
    rows = (data ?? []).map((p: any) => [p.name, p.sku, p.categories?.name ?? '—', p.current_stock, p.min_stock, moneyPlain(p.purchase_price), moneyPlain(p.current_stock * p.purchase_price), p.stock_status])
    total = [['Inventory value', moneyPlain((data ?? []).reduce((s, p) => s + p.current_stock * p.purchase_price, 0))]]
  } else if (type === 'expenses') {
    const { data } = await readAll(supabase.from('expenses').select('expense_date,name,payment_method,amount,expense_categories(name)', { count: 'exact' }).eq('status', 'active').gte('expense_date', from).lte('expense_date', to).order('expense_date', { ascending: false }).order('id'))
    head = ['Date', 'Name', 'Category', 'Method', 'Amount']
    rows = (data ?? []).map((e: any) => [e.expense_date, e.name, e.expense_categories?.name ?? '—', e.payment_method, moneyPlain(e.amount)])
    const byCat = new Map<string, number>(); (data ?? []).forEach((e: any) => byCat.set(e.expense_categories?.name ?? 'Uncategorized', (byCat.get(e.expense_categories?.name ?? 'Uncategorized') ?? 0) + +e.amount))
    total = [...byCat.entries()].map(([k, v]) => [`Category: ${k}`, moneyPlain(v)] as [string, string]).concat([['Total', moneyPlain((data ?? []).reduce((s, e) => s + +e.amount, 0))]])
  } else {
    const c = type === 'cust' ? { t: 'sales', f: 'customer_id', p: 'customers', r: 'invoice_no' } : { t: 'purchases', f: 'supplier_id', p: 'suppliers', r: 'ref_no' }
    const { data } = await readAll(supabase.from(c.t).select(`${c.r}, total, paid_amount, ${c.f}, ${c.p}(name)`, { count: 'exact' }).eq('status', 'completed').in('payment_status', ['partial', 'unpaid']).order('id'))
    const m = new Map<string, { name: string; n: number; t: number; p: number }>()
    ;(data as any[] ?? []).forEach((d) => { const k = d[c.f] ?? '', v = m.get(k) ?? { name: d[c.p]?.name ?? 'Walk-in / none', n: 0, t: 0, p: 0 }; v.n++; v.t += +d.total; v.p += +d.paid_amount; m.set(k, v) })
    head = [type === 'cust' ? 'Customer' : 'Supplier', 'Open documents', 'Total', 'Paid', 'Outstanding']; rows = [...m.values()].map((v) => [v.name, v.n, moneyPlain(v.t), moneyPlain(v.p), moneyPlain(v.t - v.p)])
    total = [['Total outstanding', moneyPlain([...m.values()].reduce((s, v) => s + v.t - v.p, 0))]]
  }
  const dated = !['stock', 'low', 'cust', 'supp'].includes(type)
  return (<div className="space-y-4 sm:space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Reports</h1><Link href="/reports/cash" className="btn-outline">Cash reconciliation</Link><Link href="/reports/net-profit" className="btn w-full sm:w-auto">Profit &amp; Loss Report</Link></div>
    <form className="card flex flex-wrap items-end gap-3 p-4"><div className="w-full sm:w-auto"><label className="label">Report</label><select name="type" defaultValue={type} className="input">{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      {dated && <><div className="w-full sm:w-auto"><label className="label">From</label><input type="date" name="from" defaultValue={from} className="input" /></div><div className="w-full sm:w-auto"><label className="label">To</label><input type="date" name="to" defaultValue={to} className="input" /></div></>}
      <button className="btn-outline w-full sm:w-auto">Run</button><div className="w-full sm:w-auto sm:ml-auto"><ExportButtons title={TYPES[type]} file={`${type}-report`} head={head} rows={rows} totals={total} meta={dated ? [`Period: ${from} to ${to}`] : [`As of ${today}`]} /></div></form>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>{head.map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="px-4 py-2">{c}</td>)}</tr>)}{!rows.length && <tr><td colSpan={head.length || 1} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">No data for this report</td></tr>}</tbody></table>
      {!!total.length && <div className="space-y-1 border-t bg-slate-50 p-4 text-right text-sm font-semibold dark:bg-slate-800/60">{total.map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>}</div></div>)
}
