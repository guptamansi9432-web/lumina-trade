'use client'
import { useActionState } from 'react'
import Link from 'next/link'
import { saveExpense } from '@/app/(app)/expenses/actions'
export default function ExpenseForm({ expense, categories, today, nowTime }: { expense?: Record<string, any>; categories: string[]; today: string; nowTime?: string }) {
  const [s, fa, pending] = useActionState(saveExpense, undefined)
  return (<form action={fa} className="card max-w-2xl space-y-4 p-6">{expense && <input type="hidden" name="id" value={expense.id} />}
    <div className="grid gap-4 sm:grid-cols-2">
      <div><label className="label">Expense Name</label><input name="name" defaultValue={expense?.name} className="input" /></div>
      <div><label className="label">Amount</label><input name="amount" type="number" inputMode="decimal" step="0.01" defaultValue={expense?.amount} className="input" /></div>
      <div><label className="label">Category</label><input name="category" list="ecats" defaultValue={expense?.expense_categories?.name} className="input" /><datalist id="ecats">{categories.map((c) => <option key={c} value={c} />)}</datalist></div>
      <div><label className="label">Payment Method</label><select name="payment_method" defaultValue={expense?.payment_method ?? 'cash'} className="input">{['cash', 'upi', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</select></div>
      <div><label className="label">Date</label><input name="expense_date" type="date" defaultValue={expense?.expense_date ?? today} className="input" /></div>
      <div><label className="label">Time</label><input name="expense_time" type="time" step="1" defaultValue={expense?.expense_time ?? nowTime ?? '12:00:00'} className="input" /></div></div>
    <div><label className="label">Description</label><textarea name="description" rows={3} defaultValue={expense?.description ?? ''} className="input" /></div>
    {s?.error && <p className="text-sm text-red-600 dark:text-red-400">{s.error}</p>}
    <div className="flex gap-2"><button className="btn max-md:flex-1" disabled={pending}>Save Expense</button><Link href="/expenses" className="btn-outline">Cancel</Link></div></form>)
}
