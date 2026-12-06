'use client'
import { useActionState } from 'react'
import Link from 'next/link'
import { saveParty } from '@/app/(app)/party-actions'
export default function PartyForm({ kind, party }: { kind: string; party?: Record<string, any> }) {
  const [s, fa, pending] = useActionState(saveParty, undefined)
  return (<form action={fa} className="card max-w-xl space-y-4 p-6">
    <input type="hidden" name="kind" value={kind} />{party && <input type="hidden" name="id" value={party.id} />}
    {[['name', 'Name'], ['mobile', 'Mobile Number'], ['email', 'Email']].map(([n, l]) => <div key={n}><label className="label">{l}</label><input name={n} defaultValue={party?.[n] ?? ''} className="input" /></div>)}
    <div><label className="label">Address</label><textarea name="address" rows={3} defaultValue={party?.address ?? ''} className="input" /></div>
    {s?.error && <p className="text-sm text-red-600 dark:text-red-400">{s.error}</p>}
    <div className="flex gap-2"><button className="btn" disabled={pending}>Save</button><Link href={`/${kind}`} className="btn-outline">Cancel</Link></div></form>)
}
