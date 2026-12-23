import Link from 'next/link'
import { FileText, Pencil, XCircle } from 'lucide-react'
import { DOC, type Kind } from '@/lib/docs'
import { money, num, fmtDate } from '@/lib/utils'
import { StatusBadge, Th, Empty } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import { cancelDoc } from '@/app/(app)/doc-actions'

export default function DocumentRows({ kind, rows }: { kind: Kind; rows: any[] }) {
  const c = DOC[kind]
  return (
    <>
      <div className="divide-y md:hidden">
        {rows.map((r) => {
          const cancelled = r.status === 'cancelled', out = cancelled ? 0 : r.total - r.paid_amount
          const qtyTotal = r[c.itemsTable].reduce((s: number, i: any) => s + Number(i.quantity), 0)
          return (
            <div key={r.id} className={`space-y-2.5 p-4 ${cancelled ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`${c.base}/${r.id}`} prefetch={false} className="font-mono text-sm font-semibold text-brand">{r[c.ref]}</Link>
                  <div className="text-sm font-medium">{r[c.partyTable]?.name ?? (kind === 'sale' ? 'Walk-in' : '—')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {c.noun} Date: {fmtDate(r[c.dateCol])} · {num(qtyTotal)} items
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {r.updated_at ? 'Updated' : 'Entered'}: {fmtDate(r.updated_at ?? r.created_at)}
                  </div>
                </div>
                <StatusBadge s={cancelled ? 'cancelled' : r.payment_status} />
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                <div><div className="text-slate-500 dark:text-slate-400">Total</div><div className="font-semibold">{money(r.total)}</div></div>
                <div><div className="text-slate-500 dark:text-slate-400">Paid</div><div className="font-semibold">{money(r.paid_amount)}</div></div>
                <div><div className="text-slate-500 dark:text-slate-400">Due</div><div className="font-semibold">{money(out)}</div></div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <Link href={`${c.base}/${r.id}`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><FileText size={14} />View</Link>
                {!cancelled && <Link href={`${c.base}/${r.id}/edit`} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>}
                {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id: r.id }} confirm={`Cancel ${r[c.ref]}? Stock will be reversed.`} label="Cancel" className="btn-outline px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"><XCircle size={14} />Cancel</ActionButton>}
              </div>
            </div>
          )
        })}
        {!rows.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">Nothing found</div>}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>
          <Th>{c.noun} #</Th><Th>{c.partyLabel}</Th><Th right>Items</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Status</Th><Th>{c.noun} Date</Th><Th>Entry / Updated</Th><Th>Actions</Th></tr></thead>
          <tbody>{rows.map((r) => {
            const cancelled = r.status === 'cancelled', out = cancelled ? 0 : r.total - r.paid_amount
            return (<tr key={r.id} className={`border-t ${cancelled ? 'text-slate-400 dark:text-slate-500' : ''}`}>
              <td className="px-4 py-3 font-mono"><Link href={`${c.base}/${r.id}`} prefetch={false} className="text-brand">{r[c.ref]}</Link></td>
              <td className="px-4 py-3">{r[c.partyTable]?.name ?? (kind === 'sale' ? 'Walk-in' : '—')}</td>
              <td className="px-4 py-3 text-right">{num(r[c.itemsTable].reduce((s: number, i: any) => s + Number(i.quantity), 0))}</td>
              <td className="px-4 py-3 text-right">{money(r.total)}</td><td className="px-4 py-3 text-right">{money(r.paid_amount)}</td>
              <td className="px-4 py-3 text-right">{money(out)}</td>
              <td className="px-4 py-3"><StatusBadge s={cancelled ? 'cancelled' : r.payment_status} /></td>
              <td className="px-4 py-3">{fmtDate(r[c.dateCol])}</td>
              <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                <div>{fmtDate(r.updated_at ?? r.created_at)}</div>
                {r.updated_at && <span className="text-[10px] font-medium text-brand">Updated</span>}
              </td>
              <td className="flex gap-3 px-4 py-3"><Link href={`${c.base}/${r.id}`} prefetch={false} aria-label="View"><FileText size={16} /></Link>
                {!cancelled && <Link href={`${c.base}/${r.id}/edit`} prefetch={false} aria-label="Edit" title="Edit"><Pencil size={16} /></Link>}
                {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id: r.id }} confirm={`Cancel ${r[c.ref]}? Stock will be reversed.`} label="Cancel"><XCircle size={16} /></ActionButton>}</td></tr>)})}
            {!rows.length && <Empty cols={10} />}</tbody></table>
      </div>
    </>
  )
}
