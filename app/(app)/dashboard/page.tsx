import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { addDays, money, num, fmtDate, todayStr, TZ } from '@/lib/utils'
import PaymentFlowCard from '@/components/PaymentFlowCard'

const UNITS = { daily: ['day', 7], weekly: ['week', 8], monthly: ['month', 12], yearly: ['year', 5] } as const
type Period = keyof typeof UNITS

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const sp = await searchParams
  const period: Period = (sp.period as Period) in UNITS ? (sp.period as Period) : 'weekly'
  const [unit, count] = UNITS[period]
  const supabase = await createClient()
  const [{ data: s }, { data: series }, { data: recent }, { data: lowItems }, { data: best }, { data: newProducts }, { data: recentSales }, { data: recentPurchases }] = await Promise.all([
    supabase.rpc('dashboard_stats', { p_tz: TZ }),
    supabase.rpc('sales_series', { p_unit: unit, p_count: count, p_tz: TZ } as any),
    supabase.from('transaction_history').select('*').order('created_at', { ascending: false }).limit(6),
    supabase.from('products').select('id,name,sku,current_stock,unit,stock_status').is('deleted_at', null)
      .in('stock_status', ['low', 'out']).order('current_stock').limit(5),
    supabase.rpc('best_selling', { p_limit: 5 }),
    supabase.from('products').select('id,name,sku,current_stock,unit').is('deleted_at', null).order('created_at', { ascending: false }).limit(3),
    supabase.from('sales').select('id,invoice_no,total,status').order('sale_date', { ascending: false }).limit(5),
    supabase.from('purchases').select('id,ref_no,total,status').order('purchase_date', { ascending: false }).limit(5),
  ])
  const st = s ?? {}
  const profit = st.month_revenue - st.month_cogs - st.month_expenses
  const rows: { bucket: string; total: number }[] = series ?? []
  const max = Math.max(...rows.map((r) => Number(r.total)), 1)
  const todayIso = todayStr()
  const yesterdayIso = addDays(todayIso, -1)
  const shortDate = (iso: string) =>
    new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const todayLabel = shortDate(todayIso)
  const yesterdayLabel = shortDate(yesterdayIso)
  const cards: [string, string, string?][] = [
    [`Today's Sales (${todayLabel})`, money(st.today_sales), `Yesterday (${yesterdayLabel}): ${money(st.yesterday_sales)}`],
    ['Total Items', num(st.total_items)],
    ['Stock In', num(st.stock_in)],
    ['Stock Out', num(st.stock_out)],
    ['Total Revenue', money(st.revenue)],
    ['Net Profit (month)', money(profit)],
    ['Total Purchases', money(st.purchases)],
    ['Total Expenses', money(st.expenses)],
  ]
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <Link href="/sales/new" prefetch={false} className="btn">+ New Sale</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {cards.map(([k, v, sub]) => (
          <div key={k} className="card p-4 sm:p-5">
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{k}</div>
            <div className="mt-2 sm:mt-3 text-xl sm:text-3xl font-bold">{v}</div>
            {sub && <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
          </div>
        ))}
      </div>
      <PaymentFlowCard
        todayLabel={todayLabel}
        yesterdayLabel={yesterdayLabel}
        data={{
          today: { upi: Number(st.flow_today_upi ?? 0), cash: Number(st.flow_today_cash ?? 0) },
          yesterday: { upi: Number(st.flow_yesterday_upi ?? 0), cash: Number(st.flow_yesterday_cash ?? 0) },
          weekly: { upi: Number(st.flow_week_upi ?? 0), cash: Number(st.flow_week_cash ?? 0) },
          monthly: { upi: Number(st.flow_month_upi ?? 0), cash: Number(st.flow_month_cash ?? 0) },
        }}
      />
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="card p-4 sm:p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Sales Overview</h2>
            <div className="flex flex-wrap gap-1 rounded-lg border p-1 text-xs sm:text-sm">
              {(Object.keys(UNITS) as Period[]).map((p) => (
                <Link key={p} href={`?period=${p}`} className={`rounded px-2.5 py-1 capitalize sm:px-3 ${p === period ? 'bg-[#4c0bb0] text-white' : 'text-slate-600 dark:text-slate-300'}`}>{p}</Link>))}
            </div></div>
          <div className="flex h-48 sm:h-56 items-end gap-1.5 sm:gap-3 border-b">
            {rows.map((r) => (
              <div key={r.bucket} className="flex flex-1 flex-col items-center justify-end" title={money(r.total)}>
                <div className="w-full rounded-t bg-brand" style={{ height: `${(Number(r.total) / max) * 100}%`, minHeight: 2 }} />
              </div>))}
          </div>
          <div className="mt-2 flex gap-1.5 sm:gap-3 text-[10px] sm:text-xs text-slate-500 dark:text-slate-400">
            {rows.map((r) => <div key={r.bucket} className="flex-1 truncate text-center">
              {new Date(r.bucket).toLocaleDateString('en-US', unit === 'year' ? { year: 'numeric', timeZone: TZ } : unit === 'month' ? { month: 'short', timeZone: TZ } : { month: 'short', day: 'numeric', timeZone: TZ })}</div>)}
          </div>
        </div>
        <div className="card space-y-3 p-5">
          <div className="flex justify-between"><h2 className="text-lg font-bold">Stock Overview</h2><Link href="/stock" className="text-sm text-brand">View All</Link></div>
          <div className="flex justify-between rounded-lg border p-3 text-sm"><span>Available Stock</span><b>{num(st.available_stock)}</b></div>
          <div className="flex justify-between rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-950/40 dark:text-amber-200"><span>Low-Stock Items</span><b>{st.low_stock}</b></div>
          <div className="flex justify-between rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/40 dark:text-red-200"><span>Out-of-Stock Items</span><b>{st.out_of_stock}</b></div>
          <div className="flex justify-between rounded-lg border p-3 text-sm"><span>Inventory Value</span><b>{money(st.inventory_value)}</b></div>
          <div className="pt-2 text-sm font-semibold">Recently Added Products</div>{newProducts?.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{p.name}</span><span className="text-slate-500 dark:text-slate-400">{num(p.current_stock)} {p.unit}</span></div>)}
          {lowItems?.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{p.name}</span><span className="text-slate-500 dark:text-slate-400">{num(p.current_stock)} {p.unit}</span></div>)}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5"><h2 className="mb-3 text-lg font-bold">Best-Selling Products</h2>{best?.map((b: any) => <div key={b.product_id} className="flex justify-between border-t py-2 text-sm"><span>{b.name}</span><span className="text-slate-500 dark:text-slate-400">{num(b.qty)} sold</span></div>)}{!best?.length && <p className="text-sm text-slate-400 dark:text-slate-500">No sales yet</p>}</div>
        <div className="card p-5"><h2 className="mb-3 text-lg font-bold">Recent Sales</h2>{recentSales?.map((r) => <Link key={r.id} href={`/sales/${r.id}`} className="flex justify-between border-t py-2 text-sm"><span className="font-mono">{r.invoice_no}</span><span>{money(r.total)}</span></Link>)}{!recentSales?.length && <p className="text-sm text-slate-400 dark:text-slate-500">None yet</p>}</div>
        <div className="card p-5"><h2 className="mb-3 text-lg font-bold">Recent Purchases</h2>{recentPurchases?.map((r) => <Link key={r.id} href={`/purchases/${r.id}`} className="flex justify-between border-t py-2 text-sm"><span className="font-mono">{r.ref_no}</span><span>{money(r.total)}</span></Link>)}{!recentPurchases?.length && <p className="text-sm text-slate-400 dark:text-slate-500">None yet</p>}</div>
      </div>
      <div className="flex justify-end"><Link href="/reports/net-profit" className="btn-outline">Net Profit Report</Link></div>
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between p-4 sm:p-5"><h2 className="text-lg font-bold">Recent Transactions</h2>
          <Link href="/history" className="btn-outline">Full History</Link></div>
        <div className="divide-y border-t md:hidden">
          {recent?.map((t) => (
            <div key={t.id} className="space-y-1 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-brand">{t.txn_no}</span>
                <span className="capitalize text-xs text-slate-500 dark:text-slate-400">{t.type.replace('_', ' ')}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium">{t.product_name ?? '—'}</span>
                <span className="font-semibold">{money(t.amount)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.quantity != null ? `Qty: ${num(Math.abs(t.quantity))}` : '—'}</span>
                <span>{fmtDate(t.created_at)}</span>
              </div>
            </div>
          ))}
          {!recent?.length && <div className="px-4 py-8 text-center text-sm text-slate-400 dark:text-slate-500">No transactions yet</div>}
        </div>
        <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>
          {['Transaction ID', 'Type', 'Product', 'Qty', 'Amount', 'Date & Time'].map((h) => <th key={h} className="px-5 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{recent?.map((t) => (
            <tr key={t.id} className="border-t"><td className="px-5 py-3 font-mono">{t.txn_no}</td>
              <td className="px-5 py-3 capitalize">{t.type.replace('_', ' ')}</td><td className="px-5 py-3">{t.product_name ?? '—'}</td>
              <td className="px-5 py-3">{t.quantity != null ? num(Math.abs(t.quantity)) : '—'}</td>
              <td className="px-5 py-3">{money(t.amount)}</td><td className="px-5 py-3">{fmtDate(t.created_at)}</td></tr>))}
            {!recent?.length && <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-400 dark:text-slate-500">No transactions yet</td></tr>}
          </tbody></table></div>
      </div>
    </div>
  )
}
