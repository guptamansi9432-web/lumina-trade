'use client'
import { useRequestId } from './useRequestId'
import { usePartyChoices } from './useCatalog'
import type { Kind } from '@/lib/docs'
import { useState, useActionState } from 'react'
type Result = { error?: string; message?: string } | undefined
type Act = (s: Result, f: FormData) => Promise<Result>
const Msg = ({ s }: { s: Result }) => s?.error ? <span role="alert" className="text-xs text-red-600 dark:text-red-400">{s.error}</span> : s?.message ? <span role="status" className="text-xs text-green-700 dark:text-green-400">{s.message}</span> : null
export function PaymentForm({ kind, id, outstanding, action }: { kind: Kind; id: string; outstanding: number; action: Act }) {
  const [s, fa, pending] = useActionState(action, undefined)
  const requestId = useRequestId(s)
  return (<form action={fa} className="flex flex-wrap items-end gap-2 print:hidden">
    <input type="hidden" name="request_id" value={requestId} />
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
    <div className="w-full sm:w-36"><label className="label">Record payment</label><input name="amount" required aria-label="Payment amount" type="number" step="0.01" min="0.01" max={outstanding} defaultValue={outstanding} className="input" /></div>
    <select name="method" aria-label="Payment method" className="input w-full sm:w-auto">{['cash', 'upi', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</select>
    <button className="btn w-full sm:w-auto" disabled={pending || !requestId}>Add payment</button><Msg s={s} /></form>)
}
export function EditForm({ version, kind, id, partyId, notes, parties, label, action }: { kind: Kind; id: string; version: number; partyId: string | null; notes: string | null; parties: { id: string; name: string }[]; label: string; action: Act }) {
  const [s, fa, pending] = useActionState(action, undefined)
  const [selected,setSelected] = useState(partyId ?? '')
  const choices = usePartyChoices(kind,parties,selected)
  return (<form action={fa} className="flex flex-wrap items-end gap-2 print:hidden">
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
    <input aria-label={'Find ' + label} className="input sm:w-44" placeholder="Name or phone" value={choices.query} onChange={e=>choices.setQuery(e.target.value)} />
    {choices.failed && <span role="alert">Could not load matches</span>}
    <div className="w-full sm:w-48"><label className="label">{label}</label><select name="party_id" aria-label={label} value={selected} onChange={e=>setSelected(e.target.value)} className="input"><option value="">—</option>{choices.rows.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
    <div className="w-full grow sm:w-auto"><label className="label">Notes</label><input name="notes" defaultValue={notes ?? ''} className="input" /></div>
    <button className="btn-outline w-full sm:w-auto" disabled={pending}>Save changes</button><Msg s={s} /></form>)
}
