'use client'
import { useRequestId } from './useRequestId'
import { useActionState } from 'react'
import { addCustomerAdvance } from '@/app/(app)/party-actions'

const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const

export default function AdvanceForm({ customerId }: { customerId: string }) {
  const [state, action, pending] = useActionState(addCustomerAdvance, undefined)

  const requestId = useRequestId(state)
  return (
    <form action={action} className="card space-y-3 p-5">
    <input type="hidden" name="request_id" value={requestId} />
      <input type="hidden" name="customer_id" value={customerId} />
      <div className="font-semibold">Add Customer Advance</div>
      <div className="grid gap-3 sm:grid-cols-4">
        <input name="amount" type="number" step="0.01" min="0.01" required placeholder="Amount" className="input" />
        <select name="method" className="input" defaultValue="cash">
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}
            </option>
          ))}
        </select>
        <input name="notes" placeholder="Notes (optional)" className="input" />
        <button className="btn" disabled={pending || !requestId}>
          {pending ? 'Saving…' : 'Add Advance'}
        </button>
      </div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      {state?.message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>}
    </form>
  )
}
