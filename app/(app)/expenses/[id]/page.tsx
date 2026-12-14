import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { money } from '@/lib/utils'
import { StatusBadge } from '@/components/ui'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { data: e } = await (await createClient()).from('expenses').select('*, expense_categories(name)').eq('id', (await params).id).maybeSingle().throwOnError()
  if (!e) notFound()
  const f: [string, React.ReactNode][] = [['Name', e.name], ['Amount', money(e.amount)], ['Category', (e as any).expense_categories?.name ?? '—'], ['Date', e.expense_date], ['Time', String(e.expense_time).slice(0, 8)],
    ['Payment method', e.payment_method.replace('_', ' ')], ['Status', <StatusBadge key="s" s={e.status} />], ['Description', e.description ?? '—']]
  return (<div className="max-w-2xl space-y-4"><Link href="/expenses" className="text-sm text-brand">← Back</Link><div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Expense Details</h1>
    {e.status === 'active' && <Link href={`/expenses/${e.id}/edit`} className="btn-outline">Edit</Link>}</div>
    <div className="card divide-y">{f.map(([k, v]) => <div key={k} className="flex justify-between p-4 text-sm"><span className="text-slate-500 dark:text-slate-400">{k}</span><span className="font-medium capitalize">{v}</span></div>)}</div></div>)
}
