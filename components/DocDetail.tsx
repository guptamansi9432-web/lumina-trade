import DocumentHistory from './DocumentHistory'
import ReturnForm from './ReturnForm'
import ShareLink from './ShareLink'
import { POS_PATH } from '@/lib/navigation'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pencil } from 'lucide-react'
import { createClient, readAll, requireResults } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { money, moneyPlain, num, fmtDate } from '@/lib/utils'
import { StatusBadge } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import ExportButtons from '@/components/ExportButtons'
import { PaymentForm, EditForm } from '@/components/DocDetailForms'
import { cancelDoc, recordPayment, updateDoc } from '@/app/(app)/doc-actions'

export default async function DocDetail({ kind, id }: { kind: Kind; id: string }) {
  const c = DOC[kind], supabase = await createClient()
  const [{ data }, { data: payments }, { data: prof }] = await Promise.all([
    supabase.from(c.table).select(`*, ${c.partyTable}(*), ${c.itemsTable}(*, products(name, sku, unit))`).eq('id', id).maybeSingle(),
    readAll(supabase.from('payments').select('*', { count: 'exact' }).eq('ref_type', kind).eq('ref_id', id).order('paid_at').order('recorded_at', { nullsFirst: true }).order('id')),
    supabase.from('profiles').select('business_name').single(),
  ]).then(requireResults)
  if (!data) notFound()
  const d: any = data
  const items: any[] = d[c.itemsTable], party = d[c.partyTable], cancelled = d.status === 'cancelled', outstanding = Math.round((d.total - d.paid_amount) * 100) / 100
  const head = ['#', 'Product', 'Qty', 'Price', 'Total']
  const rows = items.map((i, n) => [n + 1, i.products?.name ?? '', num(i.quantity), moneyPlain(i.unit_price), moneyPlain(i.line_total)])
  const totals: [string, string][] = [['Subtotal', moneyPlain(d.subtotal)], ['Discount', moneyPlain(-d.discount)],
    ...(kind === 'purchase' ? [['Additional charges', moneyPlain(d.additional_charges)] as [string, string]] : []),
    ['Tax', moneyPlain(d.tax)], ['Total', moneyPlain(d.total)],
    ...(kind === 'sale' && Number(d.advance_used ?? 0) > 0 ? [['Advance Used', moneyPlain(d.advance_used)] as [string, string]] : []),
    ['Paid', moneyPlain(d.paid_amount)],
    ['Outstanding', moneyPlain(cancelled ? 0 : outstanding)],
    ...(kind === 'sale' && Number(d.advance_added ?? 0) > 0 ? [['Advance Added', moneyPlain(d.advance_added)] as [string, string]] : [])]
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex w-full items-center justify-between gap-3">
          <Link href={c.base} className="text-sm text-brand">← Back to {c.title}</Link>
          {kind === 'sale' && <Link href={POS_PATH} prefetch={false} className="btn">+ Next sale</Link>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!cancelled && <ShareLink mobile={party?.mobile} label="Share via WhatsApp"
            text={[prof?.business_name, c.noun + ' ' + d[c.ref],fmtDate(d[c.dateCol]),
              ...rows.map(row => row[1] + ' × ' + row[2] + ' · ' + row[4]),
              ...totals.map(([name,value]) => name + ' ' + value)].filter(Boolean).join('\n')} />}
          <ExportButtons print pdfOnly title={`${c.noun} ${d[c.ref]}`} head={head} rows={rows} totals={totals}
            meta={[prof?.business_name ?? '', `${c.partyLabel}: ${party?.name ?? 'Walk-in'}`, `Date: ${fmtDate(d[c.dateCol])}`, `Status: ${cancelled ? 'cancelled' : d.payment_status}`]} file={d[c.ref]} />
          {!cancelled && <Link href={`${c.base}/${id}/edit`} className="btn-outline"><Pencil size={16} />Edit</Link>}
          {!cancelled && <ActionButton action={cancelDoc} fields={{ kind, id }} confirm="Cancel this record? Stock will be reversed." className="btn-outline text-red-700 dark:text-red-400">Cancel {c.noun.toLowerCase()}</ActionButton>}
        </div>
      </div>
      <div className="card space-y-6 p-4 sm:p-8 print:border-0 print:bg-white print:text-black print:shadow-none">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between"><div><div className="text-xl font-bold">{prof?.business_name || 'Apna Mart'}</div>
          <div className="text-sm text-slate-500 dark:text-slate-400">{kind === 'sale' ? 'Tax Invoice' : 'Purchase Record'}</div></div>
          <div className="text-sm sm:text-right"><div className="font-mono text-lg font-bold">{d[c.ref]}</div>
            <div>{c.noun} Date: {fmtDate(d[c.dateCol])}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
              Entered: {fmtDate(d.created_at)}
              {d.updated_at ? ` · Updated: ${fmtDate(d.updated_at)}` : ''}
            </div>
            <StatusBadge s={cancelled ? 'cancelled' : d.payment_status} /></div></div>
        <div className="text-sm"><div className="text-slate-500 dark:text-slate-400">{c.partyLabel}</div><div className="font-semibold">{party?.name ?? 'Walk-in customer'}</div>
          <div>{[party?.mobile, party?.email, party?.address].filter(Boolean).join(' · ')}</div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-sm"><thead className="border-b text-left text-slate-500 dark:text-slate-400"><tr><th className="py-2">Product</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">Total</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id} className="border-b"><td className="py-2">{i.products?.name} <span className="font-mono text-xs text-slate-400 dark:text-slate-500">{i.products?.sku}</span></td>
            <td className="text-right">{num(i.quantity)} {i.products?.unit}</td><td className="text-right">{money(i.unit_price)}</td><td className="text-right">{money(i.line_total)}</td></tr>)}</tbody></table></div>
        <div className="w-full space-y-1 text-sm sm:ml-auto sm:w-64">
          {totals.map(([k, v]) => <div key={k} className={`flex justify-between ${k === 'Total' ? 'border-t pt-1 text-base font-bold' : ''}`}><span>{k}</span><span>{v}</span></div>)}</div>
        {d.notes && <p className="text-sm text-slate-500 dark:text-slate-400">Notes: {d.notes}</p>}
      </div>
      {!cancelled && outstanding > 0 && <div className="card p-5"><PaymentForm kind={kind} id={id} outstanding={outstanding} action={recordPayment} /></div>}
      {!cancelled && <div className="card p-5"><EditForm key={d.version} version={d.version} kind={kind} id={id} partyId={d[c.partyFk]} notes={d.notes} parties={party ? [{ id: party.id, name: party.name }] : []} label={c.partyLabel} action={updateDoc} /></div>}
      {!cancelled && <ReturnForm key={d.version} kind={kind} id={id} version={d.version} advance={Number(d.advance_used) > 0}
        lines={items.map(i => ({id:i.id,label:i.products?.name + ' · ' + num(i.quantity) + ' ' + i.products?.unit + ' × ' + money(i.unit_price)}))} />}
      <DocumentHistory kind={kind} id={id} />
      {!!payments?.length && <div className="card p-5 text-sm print:hidden"><div className="mb-2 font-semibold">Payments</div>
        {payments.map((p) => <div key={p.id} className="flex justify-between border-t py-1"><span>{p.is_refund ? 'Refund · ' : p.is_correction && 'Correction · '}{fmtDate(p.paid_at)} · {p.method.replace('_', ' ')}</span><span>{money(p.amount)}</span></div>)}</div>}
    </div>
  )
}
