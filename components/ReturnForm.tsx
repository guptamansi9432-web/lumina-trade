'use client'
import { useState, useTransition } from 'react'
import { returnItem } from '@/app/(app)/doc-actions'
import type { Kind } from '@/lib/docs'
import { money } from '@/lib/utils'

type Preview = NonNullable<Awaited<ReturnType<typeof returnItem>>['result']>
export default function ReturnForm({ kind, id, version, lines, advance }: {
  kind: Kind; id: string; version: number; lines: {id: string; label: string}[]; advance: boolean
}) {
  const [preview, setPreview] = useState<Preview>()
  const [message, setMessage] = useState('')
  const [pending, start] = useTransition()
  const [method, setMethod] = useState('')
  return <details className="card p-5 print:hidden">
    <summary className="cursor-pointer font-semibold">Return items</summary>
    <p className="my-3 text-sm">Return one line at a time. The original document and profit will be updated. Discounts and tax are prorated. Confirm only after any required refund has been exchanged. This records the refund without transferring money.</p>
    <form className="space-y-4" onChange={() => { setPreview(undefined); setMessage('') }}
      onSubmit={e => {
        e.preventDefault()
        const form = e.currentTarget
        const fd = new FormData(form)
        const confirm = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'confirm'
        if (confirm && !preview) return
        fd.set('mode', confirm ? 'confirm' : 'preview')
        start(async () => {
          const response = await returnItem(fd)
          if (response.error) setMessage(response.error)
          else if (confirm) {
            form.reset()
            setPreview(undefined)
            setMethod('')
            setMessage('Return recorded.')
          } else setPreview(response.result)
        })
      }}>
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="doc" value={id} />
      <input type="hidden" name="version" value={version} />
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Line item</span><select name="line" className="input" required defaultValue="">
          <option value="">Choose a product</option>{lines.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select></label>
        <label><span className="label">Quantity</span><input className="input" type="number" min=".001" step=".001" name="qty" required /></label>
        <label><span className="label">Settlement</span><select name="settlement" className="input" defaultValue="" required>
          <option value="">Choose a settlement</option><option value="balance">Reduce outstanding only</option>
          <option value="refund">Refund the full return value</option>
          <option value="balance_first">Reduce outstanding, refund excess{advance ? ', then restore advance' : ''}</option>
          {advance && <option value="advance_first">Restore advance first, refund remainder</option>}
        </select></label>
        <label><span className="label">Refund method</span><select className="input" name="method" value={method} onChange={e => setMethod(e.target.value)}>
          <option value="">No money exchanged</option>{['cash','upi','bank_transfer','card','other'].map(m => <option key={m} value={m}>{m.replace('_',' ')}</option>)}
        </select></label>
        <label className="sm:col-span-2"><span className="label">Return reason</span><input className="input" name="reason" maxLength={250} required /></label>
      </fieldset>
      {preview && <div className="rounded-lg bg-brand-soft p-4 text-sm" role="status">
        <p>New total {money(preview.new_total)} · Remaining due {money(preview.outstanding)}</p>
        <p>Balance reduction {money(preview.balance_reduction)} · Advance restored {money(preview.advance_restored)}</p>
        <p className="font-semibold">Refund {kind === 'sale' ? 'to customer' : 'from supplier'} {money(preview.refund)}</p>
        {preview.refund > 0 && !method && <p>Select a refund method and preview again.</p>}
      </div>}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="btn-outline" value="preview">Preview return</button>
        {preview && <button disabled={pending || (preview.refund > 0 && !method)} value="confirm" className="btn">Confirm return</button>}
      </div>
      <p role="status" className="text-sm">{message}</p>
    </form>
  </details>
}
