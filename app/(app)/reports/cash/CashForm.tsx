'use client'
import { useState, useTransition } from 'react'
import type { DatabaseRows } from '@/lib/database.generated'
import { money } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function CashForm({day, flow, count}: {day:string; flow:Partial<Record<'sale'|'purchase'|'advance'|'expense',number>>; count:DatabaseRows['cash_counts'] | null}) {
  const router = useRouter()
  const [opening,setOpening] = useState(String(count?.opening ?? ''))
  const [closing,setClosing] = useState(String(count?.counted ?? ''))
  const [message,setMessage] = useState('')
  const [pending,start] = useTransition()
  const net = (flow.sale ?? 0) + (flow.advance ?? 0) - (flow.purchase ?? 0) - (flow.expense ?? 0)
  const expected = net + Number(opening)
  return <form className="card space-y-4 p-5" onChange={() => setMessage('')} onSubmit={e => {
    e.preventDefault()
    if (count && !confirm('Replace the saved cash count for this day?')) return
    const notes = new FormData(e.currentTarget).get('notes')
    start(async () => {
      const { error } = await createClient().from('cash_counts').upsert({
        day, opening:Number(opening), counted:Number(closing), notes, updated_at:new Date().toISOString(),
      },{onConflict:'user_id,day'})
      setMessage(error ? error.message : 'Cash count saved.')
      if (!error) router.refresh()
    })
  }}>
    <label className="block"><span className="label">Opening cash</span><input className="input" value={opening} type="number" step=".01" min="0" required onChange={e => setOpening(e.target.value)} /></label>
    {Object.entries({'Cash sales net of refunds':flow.sale,'Net advances':flow.advance,'Purchases':-(flow.purchase ?? 0),'Expenses':-(flow.expense ?? 0)}).map(([k,v]) =>
      <div key={k} className="flex justify-between text-sm"><span>{k}</span><span>{money(v ?? 0)}</span></div>)}
    <p className="flex justify-between border-t pt-3 font-bold">Expected cash <span>{opening ? money(expected) : '—'}</span></p>
    <label className="block"><span className="label">Counted cash</span><input className="input" value={closing} type="number" step=".01" min="0" required onChange={e => setClosing(e.target.value)} /></label>
    <p aria-live="polite">Difference <b>{opening && closing ? money(Number(closing)-expected) : '—'}</b></p>
    <input className="input" name="notes" defaultValue={count?.notes ?? ''} aria-label="Notes" placeholder="Notes about the difference" />
    <button className="btn" disabled={pending}>{count ? 'Update count' : 'Save count'}</button>
    <p role="status">{message}</p>
  </form>
}
