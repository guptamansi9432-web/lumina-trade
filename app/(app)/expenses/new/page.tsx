import ExpenseForm from '@/components/ExpenseForm'
import { createClient } from '@/lib/supabase/server'
import { todayStr, nowTimeStr } from '@/lib/utils'
export default async function Page() {
  const { data } = await (await createClient()).from('expense_categories').select('name').order('name').throwOnError()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Add Expense</h1><ExpenseForm categories={data?.map((c) => c.name) ?? []} today={todayStr()} nowTime={nowTimeStr()} /></div>
}
