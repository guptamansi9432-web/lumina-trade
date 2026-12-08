import { notFound, redirect } from 'next/navigation'
import DocForm, { type DocInitial } from '@/components/DocForm'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { dateStr } from '@/lib/utils'
import { updatePurchase, updateSale } from '@/app/(app)/doc-actions'

export default async function DocEdit({ kind, id }: { kind: Kind; id: string }) {
  const c = DOC[kind], supabase = await createClient()
  const [{ data: doc }, { data: parties }, { data: products }, { data: profile }] = await Promise.all([
    supabase.from(c.table).select(`*, ${c.itemsTable}(product_id, quantity, unit_price)`).eq('id', id).maybeSingle(),
    kind === 'sale'
      ? supabase.from('customers').select('id,name,mobile,advance_balance').is('deleted_at', null).order('name')
      : supabase.from('suppliers').select('id,name').is('deleted_at', null).order('name'),
    supabase.from('products').select('id,name,sku,unit,selling_price,purchase_price,current_stock').is('deleted_at', null).order('name'),
    supabase.from('profiles').select('role,tax_enabled,tax_rate').single(),
  ])
  if (!doc) notFound()
  const d: any = doc
  if (d.status === 'cancelled') redirect(`${c.base}/${id}`)

  const initial: DocInitial = {
    id: d.id,
    party_id: d[c.partyFk] ?? null,
    items: (d[c.itemsTable] ?? []).map((it: any) => ({
      product_id: it.product_id,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
    })),
    discount: Number(d.discount ?? 0),
    charges: kind === 'purchase' ? Number(d.additional_charges ?? 0) : 0,
    tax: Number(d.tax ?? 0),
    subtotal: Number(d.subtotal ?? 0),
    total: Number(d.total ?? 0),
    paid_amount: Number(d.paid_amount ?? 0),
    advance_used: kind === 'sale' ? Number(d.advance_used ?? 0) : 0,
    advance_added: kind === 'sale' ? Number(d.advance_added ?? 0) : 0,
    payment_method: d.payment_method,
    payment_status: d.payment_status,
    doc_date: d[c.dateCol] ? dateStr(d[c.dateCol]) : undefined,
    notes: d.notes ?? null,
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Edit {c.noun} <span className="font-mono text-lg text-slate-500 dark:text-slate-400">{d[c.ref]}</span></h1>
      <DocForm
        kind={kind}
        parties={parties ?? []}
        products={(products ?? []) as any}
        taxEnabled={!!profile?.tax_enabled}
        taxRate={Number(profile?.tax_rate ?? 0)}
        canEditPrice={profile?.role !== 'staff'}
        initial={initial}
        action={kind === 'sale' ? updateSale : updatePurchase}
      />
    </div>
  )
}
