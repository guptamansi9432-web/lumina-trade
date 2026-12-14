import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { validPeriod, money, moneyPlain, todayStr, addDays, TZ } from '@/lib/utils'
import ExportButtons from '@/components/ExportButtons'
const P = ['daily', 'weekly', 'monthly', 'yearly', 'custom'] as const
export default async function NetProfit({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams, today = todayStr(), period = (P as readonly string[]).includes(sp.period ?? '') ? sp.period! : 'monthly'
  let from = today.slice(0, 7) + '-01', to = today
  if (period === 'daily') from = today; else if (period === 'weekly') from = addDays(today, -6); else if (period === 'yearly') from = today.slice(0, 4) + '-01-01'
  else if (period === 'custom' && sp.from && sp.to) { from = sp.from; to = sp.to }
  if (!validPeriod(from, to)) return <Link href="/reports/net-profit">Invalid dates. Reset date range</Link>
  const supabase = await createClient()
  const { data: r } = await supabase.rpc('profit_report', { p_from: from, p_to: to, p_tz: TZ }).throwOnError()
  if (r?.net == null || r.gross == null) throw new Error('Profit totals unavailable')
  const x = r, gross = x.gross, net = x.net, totalExp = x.operating_expenses + x.other_expenses
  const netRevenue = x.revenue - x.discounts - x.returns
  const margin = netRevenue ? (net / netRevenue) * 100 : 0
  const trend: { month: string; revenue: number; expenses: number; profit: number }[] = x.trend ?? [], max = Math.max(...trend.map((t) => t.revenue), 1)
  const cats: { name: string; type: string; total: number }[] = x.categories ?? []
  const stmt: [string, number][] = [['Total Sales Revenue', x.revenue], ['Less: Sales Discounts', -x.discounts], ['Less: Sales Returns', -x.returns], ['Less: Cost of Goods Sold (COGS)', -x.cogs], ['Gross Profit', gross],
    ['Less: Operating Expenses', -x.operating_expenses], ['Less: Other Expenses', -x.other_expenses], ['Net Profit', net]]
  return (<div className="space-y-4 sm:space-y-6"><div className="flex items-center gap-3"><Link href="/dashboard" className="btn-outline p-2" aria-label="Back"><ArrowLeft size={16} /></Link><h1 className="text-2xl font-bold">Net Profit Report</h1></div>
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <div className="flex flex-wrap gap-1 rounded-lg border p-1 text-xs sm:text-sm">{P.map((p) => <Link key={p} href={`?period=${p}`} className={`rounded px-2.5 py-1 capitalize sm:px-3 ${p === period ? 'bg-[#4c0bb0] text-white' : 'text-slate-600 dark:text-slate-300'}`}>{p === 'custom' ? 'Custom Range' : p}</Link>)}</div>
      <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="period" value="custom" /><input type="date" name="from" defaultValue={from} className="input w-full sm:w-auto" /><span className="text-xs text-slate-500">to</span><input type="date" name="to" defaultValue={to} className="input w-full sm:w-auto" /><button className="btn-outline w-full sm:w-auto">Apply</button></form>
      <div className="w-full sm:w-auto sm:ml-auto"><ExportButtons title="Net Profit Report" file={`net-profit-${from}_${to}`} meta={[`Period: ${from} to ${to}`]} head={['Line', 'Amount']} rows={[...stmt.map(([k, v]) => [k, moneyPlain(v)]), ['Net Profit Margin', margin.toFixed(1) + '%'], ...cats.map((c) => [`Expense: ${c.name}`, moneyPlain(c.total)])]} /></div></div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[['Total Sales Revenue', x.revenue], ['Gross Profit', gross], ['Total Expenses', totalExp], ['Net Profit', net]].map(([k, v]) => <div key={k as string} className="card p-4 sm:p-5"><div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{k}</div>
      <div className={`mt-2 text-xl sm:text-3xl font-bold ${k === 'Net Profit' ? (net >= 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400') : ''}`}>{money(v as number)}</div>{k === 'Net Profit' && <div className="text-xs text-slate-500 dark:text-slate-400">{margin.toFixed(1)}% margin</div>}</div>)}</div>
    <div className="grid gap-6 lg:grid-cols-5"><div className="card p-5 lg:col-span-3"><h2 className="font-bold">Revenue, Expenses &amp; Net Profit Trends</h2><p className="mb-4 text-sm text-slate-500 dark:text-slate-400">Last 6 months to {to}</p>
      <div className="flex h-60 items-end gap-4 border-b">{trend.map((t) => <div key={t.month} className="flex flex-1 items-end justify-center gap-1" title={`${t.month}: ${money(t.revenue)} / ${money(t.expenses)} / ${money(t.profit)}`}>
        {[[t.revenue, 'bg-brand'], [t.expenses, 'bg-amber-600'], [Math.max(t.profit, 0), 'bg-green-600']].map(([v, c], i) => <div key={i} className={`w-1/4 rounded-t ${c}`} style={{ height: `${(Number(v) / max) * 100}%`, minHeight: 2 }} />)}</div>)}</div>
      <div className="mt-2 flex gap-4 text-xs text-slate-500 dark:text-slate-400">{trend.map((t) => <div key={t.month} className="flex-1 text-center">{t.month}</div>)}</div>
      <div className="mt-3 flex gap-4 text-xs"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-brand" />Revenue</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-600" />Expenses</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-green-600" />Net Profit</span></div></div>
      <div className="card p-5 lg:col-span-2"><h2 className="font-bold">Net Profit Calculation</h2><p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Complete income &amp; cost statement</p>
        {stmt.map(([k, v]) => { const key = k === 'Gross Profit' || k === 'Net Profit'; return <div key={k} className={`flex justify-between border-t py-2 text-sm ${key ? 'bg-slate-50 px-2 font-bold dark:bg-slate-800/60' : ''}`}><span>{k}{k === 'Net Profit' && <div className="text-xs font-normal text-slate-500 dark:text-slate-400">Margin: {margin.toFixed(1)}%</div>}</span>
          <span className={v < 0 && !key ? 'text-red-700 dark:text-red-400' : ''}>{money(v)}</span></div> })}</div></div>
    <div className="card overflow-x-auto"><div className="flex justify-between p-5"><div><h2 className="font-bold">Expense Breakdown by Category</h2><p className="text-sm text-slate-500 dark:text-slate-400">Operational and overhead spend distribution</p></div><Link href="/expenses" className="text-sm text-brand">Manage Expenses</Link></div>
      <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr><th className="px-5 py-2">Category</th><th>Type</th><th>Share</th><th className="px-5 text-right">Total</th></tr></thead>
        <tbody>{cats.map((c) => { const pct = totalExp ? (c.total / totalExp) * 100 : 0; return <tr key={c.name} className="border-t"><td className="px-5 py-3">{c.name}</td><td><span className="badge bg-slate-100 capitalize dark:bg-slate-800 dark:text-slate-200">{c.type}</span></td>
          <td><div className="flex items-center gap-2"><div className="h-1.5 w-32 rounded bg-slate-200 dark:bg-slate-800"><div className="h-1.5 rounded bg-brand" style={{ width: `${pct}%` }} /></div>{pct.toFixed(0)}%</div></td><td className="px-5 text-right">{money(c.total)}</td></tr> })}
          {!cats.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-400 dark:text-slate-500">No expenses in this period</td></tr>}</tbody></table></div></div>)
}
