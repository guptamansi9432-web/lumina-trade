import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { money, num, fmtDate } from '@/lib/utils'
import { TypeBadge } from '@/components/ui'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, supabase = await createClient()
  const { data: t } = await supabase.from('transaction_history').select('*').eq('id', id).maybeSingle().throwOnError()
  if (!t) notFound()
  const { data: u } = await supabase.from('profiles').select('full_name').eq('id', t.created_by).maybeSingle().throwOnError()
  const f: [string, React.ReactNode][] = [['Transaction ID', t.txn_no], ['Type', <TypeBadge key="t" t={t.type} />], ['Product / Entity', t.product_name ?? '—'],
    ['Quantity', t.quantity == null ? '—' : num(t.quantity)], ['Amount', money(t.amount)], ['Previous stock', t.previous_stock == null ? '—' : num(t.previous_stock)],
    ['Updated stock', t.updated_stock == null ? '—' : num(t.updated_stock)], ['Date & time', fmtDate(t.created_at)], ['Performed by', u?.full_name ?? '—'], ['Description', t.description ?? '—']]
  return (<div className="max-w-2xl space-y-4"><Link href="/history" className="text-sm text-brand">← Back to History</Link><h1 className="text-2xl font-bold">Transaction Details</h1>
    <div className="card divide-y">{f.map(([k, v]) => <div key={k} className="flex justify-between p-4 text-sm"><span className="text-slate-500 dark:text-slate-400">{k}</span><span className="font-medium">{v}</span></div>)}</div></div>)
}
