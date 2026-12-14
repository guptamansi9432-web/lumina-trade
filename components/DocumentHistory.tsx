import { createClient, readAll } from '@/lib/supabase/server'
import { fmtDate, money } from '@/lib/utils'
import type { Kind } from '@/lib/docs'

export default async function DocumentHistory({ kind, id }: { kind: Kind; id: string }) {
  const db = await createClient()
  const { data } = await readAll(db.from('audit_logs').select('id,action,details,created_at',{count:'exact'})
    .eq('entity',kind).eq('entity_id',id).order('created_at',{ascending:false}).order('id'))
  return <details className="card p-5 text-sm print:hidden">
    <summary className="cursor-pointer font-semibold">Change history ({data.length})</summary>
    {data.map(row => {
      const d = row.details ?? {}
      return <div className="mt-3 space-y-1 border-t pt-3" key={row.id}>
        <div className="flex flex-wrap justify-between gap-2"><b className="capitalize">{row.action.replaceAll('_',' ')}</b><time>{fmtDate(row.created_at)}</time></div>
        {d.old_total != null && <p>Total {money(d.old_total)} → {money(d.new_total)}</p>}
        {d.old_paid != null && <p>Paid {money(d.old_paid)} → {money(d.new_paid)}</p>}
        {d.amount != null && <p>{money(d.amount)} · {d.method}</p>}
        {d.refund != null && <p>{d.quantity} returned · {d.reason} · Refund {money(d.refund)} {d.method} · Advance restored {money(d.advance_restored)}</p>}
        {Object.entries(d.cost_changes ?? {}).map(([key, change]) => {
          const cost = change as {old:number; new:number}
          return <p key={key}>Product {key.slice(0,8)} · Cost {money(cost.old)} → {money(cost.new)}</p>
        })}
      </div>
    })}
  </details>
}
