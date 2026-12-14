import type { PartyKind } from '@/lib/docs'
import { createClient, readAll } from '@/lib/supabase/server'
import { fmtDate, moneyPlain } from '@/lib/utils'
import ExportButtons from './ExportButtons'
import ShareLink from './ShareLink'

export default async function Statement({kind,id,name,mobile}: {kind:PartyKind;id:string;name:string;mobile:string|null}) {
  const db = await createClient()
  const { data } = await readAll<{event_time:string;reference:string;description:string;debit:number;credit:number;balance:number}>(db.rpc('party_statement',{p_kind:kind,p_party:id},{count:'exact'}))
  const head = ['Date','Reference','Entry','Debit','Credit','Outstanding']
  const rows = data.map(r => [fmtDate(r.event_time),r.reference,r.description,moneyPlain(r.debit),moneyPlain(r.credit),moneyPlain(r.balance)])
  const due = data.at(-1)?.balance ?? 0
  return <section className="card space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Account statement</h2>
      <ExportButtons title="Account statement" meta={[name]} file={'statement-'+id} head={head} rows={rows} />
      {due > 0 && <ShareLink label="Draft WhatsApp reminder" mobile={mobile}
        text={kind==='customers' ? 'Hello '+name+', your outstanding balance is '+moneyPlain(due)+'. Please confirm when you can settle it. Thank you.' :
        'Hello '+name+', our records show that we owe you '+moneyPlain(due)+'. Please confirm the balance.'} />}
    </div>
    <details><summary className="cursor-pointer text-sm text-brand">View {data.length} entries</summary>
      <div className="max-h-96 overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm">
        <thead><tr>{head.map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map((row,i) => <tr className="border-t" key={i}>{row.map((c,j) => <td key={j} className="p-2">{c}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </section>
}
