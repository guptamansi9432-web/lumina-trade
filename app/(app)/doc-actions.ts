'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { TZ } from '@/lib/utils'

type R = { error?: string; message?: string; redirectTo?: string } | undefined
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
const amountSchema = z.coerce.number().finite().nonnegative().lt(10_000_000_000)
  .multipleOf(0.01, 'Use up to two decimal places for money')
const baseSchema = z.object({
  version: z.number().int().positive().optional(),
  id: z.string().uuid().optional(),
  party_id: z.string().uuid().nullable().optional(),
  new_party: z.object({ name: z.string().trim(), mobile: z.string().optional() }).nullable().optional(),
  items: z.array(z.object({ product_id: z.string().uuid('Select a product for every row'), quantity: z.coerce.number().finite().positive('Quantity must be above 0').multipleOf(0.001, 'Use up to three decimal places for quantity'), unit_price: amountSchema })).min(1, 'Add at least one item'),
  discount: amountSchema.default(0), charges: amountSchema.default(0), tax: amountSchema.default(0),
  method: z.enum(METHODS), paid: amountSchema,
  advance_used: amountSchema.default(0), advance_added: amountSchema.default(0),
  doc_date: z.string().date().optional(),
  key: z.string().optional(), notes: z.string().optional(),
})

function refreshDocuments(kind: Kind) {
  revalidatePath(DOC[kind].base, 'layout')
  revalidatePath(kind === 'sale' ? '/customers' : '/suppliers', 'layout')
  if (kind === 'sale') revalidatePath('/other-stock')
  revalidatePath('/stock')
  revalidatePath('/dashboard')
  revalidatePath('/reports', 'layout')
}

async function run(kind: Kind, fd: FormData, edit = false): Promise<R> {
  const c = DOC[kind]
  let raw: unknown
  try { raw = JSON.parse(String(fd.get('payload') ?? '{}')) } catch { return { error: 'Invalid form data' } }
  const p = baseSchema.safeParse(raw)
  if (!p.success) return { error: p.error.issues[0].message }
  const d = p.data
  if (edit && (!d.id || !d.version)) return { error: 'Reload the document before editing' }
  if (!edit && (!d.key || d.key.length < 8)) return { error: 'Please retry' }
  const supabase = await createClient()
  const args = {
    ...(edit ? { p_id: d.id, p_version: d.version } : { p_key: d.key }),
    p_items: d.items, p_discount: d.discount, p_tax: d.tax, p_method: d.method, p_paid: d.paid,
    p_notes: d.notes || null, p_date: d.doc_date || null, p_tz: TZ,
    p_new_name: !d.party_id ? d.new_party?.name || null : null,
    p_new_mobile: !d.party_id ? d.new_party?.mobile || null : null,
    ...(kind === 'sale' ? {
      p_customer: d.party_id ?? null, p_advance_used: d.advance_used, p_advance_added: d.advance_added,
      ...(edit ? { p_refresh_costs: fd.get('refresh_costs') === 'yes' } : {}),
    } : { p_supplier: d.party_id ?? null, p_charges: d.charges }),
  }
  const { data, error } = await supabase.rpc(edit ? c.updateRpc : c.createRpc, args)
  if (error) return { error: error.message }
  if (!data) return { error: 'Check the document list to verify whether it was saved.' }
  refreshDocuments(kind)
  return { redirectTo: `${c.base}/${data}` }
}

export async function createSale(_: R, fd: FormData) { return run('sale', fd) }
export async function createPurchase(_: R, fd: FormData) { return run('purchase', fd) }
export async function updateSale(_: R, fd: FormData) { return run('sale', fd, true) }
export async function updatePurchase(_: R, fd: FormData) { return run('purchase', fd, true) }

const kindOf = (fd: FormData): Kind | null => { const k = String(fd.get('kind')); return k === 'sale' || k === 'purchase' ? k : null }
export async function cancelDoc(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const { error } = await (await createClient()).rpc(DOC[kind].cancelRpc, { p_id: String(fd.get('id')) })
  if (error) return { error: error.message }
  refreshDocuments(kind)
}
export async function recordPayment(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const amount = Number(fd.get('amount')), method = String(fd.get('method'))
  if (!(amount > 0) || !z.enum(METHODS).safeParse(method).success) return { error: 'Enter a valid amount' }
  const request = z.string().uuid().safeParse(fd.get('request_id'))
  if (!request.success) return { error: 'Reload before recording a payment' }
  const { error } = await (await createClient()).rpc('record_payment', {
    p_type: kind, p_id: String(fd.get('id')), p_amount: amount, p_method: method, p_request_id: request.data,
  })
  if (error) return { error: error.message }
  refreshDocuments(kind); return { message: 'Payment recorded' }
}
export async function updateDoc(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const { error } = await (await createClient()).rpc('edit_doc_details', {
    p_kind: kind, p_id: String(fd.get('id')), p_version: Number(fd.get('version')),
    p_party: fd.get('party_id') || null, p_notes: fd.get('notes') || null,
  })
  if (error) return { error: error.message }
  refreshDocuments(kind); return { message: 'Saved' }
}

const returnSchema = z.object({
  kind: z.enum(['sale','purchase']), doc: z.string().uuid(), version: z.coerce.number().int().positive(),
  line: z.string().uuid(), qty: z.coerce.number().positive().multipleOf(0.001),
  settlement: z.enum(['balance','refund','balance_first','advance_first']),
  method: z.enum(METHODS).or(z.literal('')), reason: z.string().trim().min(1).max(250),
  mode: z.enum(['preview','confirm']),
})

export async function returnItem(fd: FormData) {
  const parsed = returnSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return { error: 'Check the item, quantity, settlement and return reason.' }
  const d = parsed.data
  const { data, error } = await (await createClient()).rpc('partial_return', {
    p_kind: d.kind, p_doc: d.doc, p_version: d.version, p_line: d.line, p_qty: d.qty,
    p_settlement: d.settlement, p_refund_method: d.method || null, p_reason: d.reason, p_preview: d.mode === 'preview',
  })
  if (error) return { error: error.message }
  if (d.mode === 'confirm') {
    refreshDocuments(d.kind)
    revalidatePath('/history')
  }
  return { result: data as { refund: number; balance_reduction: number; advance_restored: number; new_total: number; outstanding: number } }
}
