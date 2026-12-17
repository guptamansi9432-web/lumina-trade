'use client'
import { useRequestId } from './useRequestId'
import { useActionState } from 'react'
import Link from 'next/link'
import { saveParty } from '@/app/(app)/party-actions'
import { money } from '@/lib/utils'

const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const

export default function PartyForm({ kind, party }: { kind: string; party?: Record<string, any> }) {
  const [s, fa, pending] = useActionState(saveParty, undefined)
  const isCustomer = kind === 'customers'
  const requestId = useRequestId()
  return (<form action={fa} className="card max-w-xl space-y-4 p-6">
    <input type="hidden" name="request_id" value={requestId} />
    <input type="hidden" name="kind" value={kind} />{party && <input type="hidden" name="id" value={party.id} />}
    {[['name', 'Name'], ['mobile', 'Mobile Number'], ['email', 'Email']].map(([n, l]) => <div key={n}><label className="label">{l}</label><input name={n} inputMode={n === 'mobile' ? 'tel' : n === 'email' ? 'email' : undefined} defaultValue={party?.[n] ?? ''} className="input" /></div>)}
    <div><label className="label">Address</label><textarea name="address" rows={3} defaultValue={party?.address ?? ''} className="input" /></div>
    {isCustomer && (
      <div className="space-y-3 rounded-lg border bg-slate-50/70 p-4 dark:bg-slate-800/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">Add Advance (optional)</div>
          {party && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Current Advance: <b className="text-emerald-700 dark:text-emerald-400">{money(party.advance_balance ?? 0)}</b>
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Advance Amount</label>
            <input name="advance_amount" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" className="input" />
          </div>
          <div>
            <label className="label">Payment Method</label>
            <select name="advance_method" defaultValue="cash" className="input">
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label">Advance Notes (optional)</label>
          <input name="advance_notes" placeholder="e.g. Opening advance / deposit" className="input" />
        </div>
      </div>
    )}
    {s?.error && <p className="text-sm text-red-600 dark:text-red-400">{s.error}</p>}
    <div className="flex gap-2"><button className="btn max-md:flex-1" disabled={pending || !requestId}>{pending ? 'Saving…' : 'Save'}</button><Link href={`/${kind}`} className="btn-outline">Cancel</Link></div></form>)
}
