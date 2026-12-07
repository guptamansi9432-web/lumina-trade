'use client'
import { useActionState } from 'react'
type Act = (s: any, f: FormData) => Promise<{ error?: string; message?: string } | undefined>
const Msg = ({ s }: { s: any }) => s?.error ? <span className="text-xs text-red-600 dark:text-red-400">{s.error}</span> : s?.message ? <span className="text-xs text-green-700 dark:text-green-400">{s.message}</span> : null
export function PaymentForm({ kind, id, outstanding, action }: { kind: string; id: string; outstanding: number; action: Act }) {
  const [s, fa, pending] = useActionState(action, undefined)
  return (<form action={fa} className="flex flex-wrap items-end gap-2 print:hidden">
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
    <div className="w-full sm:w-36"><label className="label">Record payment</label><input name="amount" type="number" step="0.01" min="0.01" max={outstanding} defaultValue={outstanding} className="input" /></div>
    <select name="method" className="input w-full sm:w-auto">{['cash', 'upi', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</select>
    <button className="btn w-full sm:w-auto" disabled={pending}>Add payment</button><Msg s={s} /></form>)
}
export function EditForm({ kind, id, partyId, notes, parties, label, action }: { kind: string; id: string; partyId: string | null; notes: string | null; parties: { id: string; name: string }[]; label: string; action: Act }) {
  const [s, fa, pending] = useActionState(action, undefined)
  return (<form action={fa} className="flex flex-wrap items-end gap-2 print:hidden">
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
    <div className="w-full sm:w-48"><label className="label">{label}</label><select name="party_id" defaultValue={partyId ?? ''} className="input"><option value="">—</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
    <div className="w-full grow sm:w-auto"><label className="label">Notes</label><input name="notes" defaultValue={notes ?? ''} className="input" /></div>
    <button className="btn-outline w-full sm:w-auto" disabled={pending}>Save changes</button><Msg s={s} /></form>)
}
