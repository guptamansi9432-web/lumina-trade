'use client'
import { useActionState } from 'react'
import { adjustStock } from '@/app/(app)/stock/actions'
export default function AdjustForm({ id }: { id: string }) {
  const [s, fa, pending] = useActionState(adjustStock, undefined)
  return (<form action={fa} className="card flex flex-wrap items-end gap-3 p-4"><input type="hidden" name="id" value={id} />
    <div className="w-full sm:w-auto"><label className="label">Type</label><select name="type" className="input"><option value="stock_in">Stock In</option><option value="stock_out">Stock Out</option><option value="adjustment">Adjustment (+/−)</option></select></div>
    <div className="w-full sm:w-32"><label className="label">Quantity</label><input name="qty" type="number" step="any" className="input" /></div>
    <div className="w-full grow sm:w-auto"><label className="label">Reason</label><input name="reason" className="input" placeholder="e.g. Damaged during QC" /></div>
    <button className="btn w-full sm:w-auto" disabled={pending}>Apply</button>
    {s?.error && <span className="text-sm text-red-600 dark:text-red-400">{s.error}</span>}{s?.message && <span className="text-sm text-green-700 dark:text-green-400">{s.message}</span>}</form>)
}
