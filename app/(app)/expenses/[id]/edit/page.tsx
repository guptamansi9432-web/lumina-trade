import { notFound } from 'next/navigation'
import ExpenseForm from '@/components/ExpenseForm'
import { requireResults, createClient } from '@/lib/supabase/server'
import { todayStr } from '@/lib/utils'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient(), { id } = await params
  const [{ data: e }, { data: c }] = await Promise.all([supabase.from('expenses').select('*, expense_categories(name)').eq('id', id).eq('status', 'active').maybeSingle(), supabase.from('expense_categories').select('name').order('name')]).then(requireResults)
  if (!e) notFound()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Edit Expense</h1><ExpenseForm expense={e} categories={c?.map((x) => x.name) ?? []} today={todayStr()} /></div>
}
