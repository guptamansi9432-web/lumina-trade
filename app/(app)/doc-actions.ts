'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'
import { TZ } from '@/lib/utils'

type R = { error?: string; message?: string } | undefined
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
const baseSchema = z.object({
  id: z.string().uuid().optional(),
  party_id: z.string().uuid().nullable().optional(),
  new_party: z.object({ name: z.string().trim(), mobile: z.string().optional() }).nullable().optional(),
  items: z.array(z.object({ product_id: z.string().uuid('Select a product for every row'), quantity: z.coerce.number().positive('Quantity must be above 0'), unit_price: z.coerce.number().min(0) })).min(1, 'Add at least one item'),
  discount: z.coerce.number().min(0).default(0), charges: z.coerce.number().min(0).default(0), tax: z.coerce.number().min(0).default(0),
  method: z.enum(METHODS), paid: z.coerce.number().min(0),
  advance_used: z.coerce.number().min(0).default(0), advance_added: z.coerce.number().min(0).default(0),
  doc_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  key: z.string().optional(), notes: z.string().optional(),
})

async function resolveParty(supabase: Awaited<ReturnType<typeof createClient>>, kind: Kind, d: z.infer<typeof baseSchema>) {
  const c = DOC[kind]
  let party = d.party_id ?? null
  if (!party && d.new_party?.name) {
    const { data, error } = await supabase.from(c.partyTable).insert({ name: d.new_party.name, mobile: d.new_party.mobile || null }).select('id').single()
    if (error) return { error: error.message, party: null }
    party = data.id
  }
  return { error: null, party }
}

async function run(kind: Kind, fd: FormData): Promise<R> {
  const c = DOC[kind]
  let raw: unknown
  try { raw = JSON.parse(String(fd.get('payload') ?? '{}')) } catch { return { error: 'Invalid form data' } }
  const p = baseSchema.safeParse(raw)
  if (!p.success) return { error: p.error.issues[0].message }
  const d = p.data
  if (!d.key || d.key.length < 8) return { error: 'Please retry' }
  const supabase = await createClient()
  const common = {
    p_items: d.items,
    p_discount: d.discount,
    p_tax: d.tax,
    p_method: d.method,
    p_paid: d.paid,
    p_key: d.key,
    p_notes: d.notes || null,
    p_date: d.doc_date || null,
    p_tz: TZ,
  }
  let id: string | null = null
  let error: { message: string } | null = null
  if (kind === 'sale') {
    const res = await supabase.rpc('create_sale', {
      p_customer: d.party_id ?? null,
      ...common,
      p_new_name: !d.party_id ? (d.new_party?.name || null) : null,
      p_new_mobile: !d.party_id ? (d.new_party?.mobile || null) : null,
      p_advance_used: d.advance_used,
      p_advance_added: d.advance_added,
    } as any)
    id = res.data; error = res.error
  } else {
    const { error: partyErr, party } = await resolveParty(supabase, kind, d)
    if (partyErr) return { error: partyErr }
    const res = await supabase.rpc('create_purchase', { p_supplier: party, p_charges: d.charges, ...common } as any)
    id = res.data; error = res.error
  }
  if (error) return { error: error.message }
  revalidatePath(c.base); revalidatePath(kind === 'sale' ? '/customers' : '/suppliers'); revalidatePath('/stock'); revalidatePath('/dashboard'); revalidatePath('/history'); revalidatePath('/reports')
  redirect(`${c.base}/${id}`)
}

async function runUpdate(kind: Kind, fd: FormData): Promise<R> {
  const c = DOC[kind]
  let raw: unknown
  try { raw = JSON.parse(String(fd.get('payload') ?? '{}')) } catch { return { error: 'Invalid form data' } }
  const p = baseSchema.safeParse(raw)
  if (!p.success) return { error: p.error.issues[0].message }
  const d = p.data
  if (!d.id) return { error: 'Missing document ID' }
  const supabase = await createClient()
  const common = {
    p_id: d.id,
    p_items: d.items,
    p_discount: d.discount,
    p_tax: d.tax,
    p_method: d.method,
    p_paid: d.paid,
    p_notes: d.notes || null,
    p_date: d.doc_date || null,
    p_tz: TZ,
  }
  let error: { message: string } | null = null
  if (kind === 'sale') {
    const res = await supabase.rpc('update_sale', {
      p_customer: d.party_id ?? null,
      ...common,
      p_new_name: !d.party_id ? (d.new_party?.name || null) : null,
      p_new_mobile: !d.party_id ? (d.new_party?.mobile || null) : null,
      p_advance_used: d.advance_used,
      p_advance_added: d.advance_added,
    } as any)
    error = res.error
  } else {
    const { error: partyErr, party } = await resolveParty(supabase, kind, d)
    if (partyErr) return { error: partyErr }
    const res = await supabase.rpc('update_purchase', { p_supplier: party, p_charges: d.charges, ...common } as any)
    error = res.error
  }
  if (error) return { error: error.message }
  revalidatePath(c.base); revalidatePath(`${c.base}/${d.id}`); revalidatePath(kind === 'sale' ? '/customers' : '/suppliers'); revalidatePath('/stock'); revalidatePath('/dashboard'); revalidatePath('/history'); revalidatePath('/reports')
  redirect(`${c.base}/${d.id}`)
}

export async function createSale(_: R, fd: FormData) { return run('sale', fd) }
export async function createPurchase(_: R, fd: FormData) { return run('purchase', fd) }
export async function updateSale(_: R, fd: FormData) { return runUpdate('sale', fd) }
export async function updatePurchase(_: R, fd: FormData) { return runUpdate('purchase', fd) }

const kindOf = (fd: FormData): Kind | null => { const k = String(fd.get('kind')); return k === 'sale' || k === 'purchase' ? k : null }
export async function cancelDoc(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const { error } = await (await createClient()).rpc(DOC[kind].cancelRpc as any, { p_id: String(fd.get('id')) })
  if (error) return { error: error.message }
  revalidatePath(DOC[kind].base); revalidatePath(kind === 'sale' ? '/customers' : '/suppliers'); revalidatePath('/stock'); revalidatePath('/dashboard')
}
export async function recordPayment(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const amount = Number(fd.get('amount')), method = String(fd.get('method'))
  if (!(amount > 0) || !METHODS.includes(method as any)) return { error: 'Enter a valid amount' }
  const { error } = await (await createClient()).rpc('record_payment', { p_type: kind, p_id: String(fd.get('id')), p_amount: amount, p_method: method } as any)
  if (error) return { error: error.message }
  revalidatePath(DOC[kind].base, 'layout'); return { message: 'Payment recorded' }
}
export async function updateDoc(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const c = DOC[kind]
  const { error } = await (await createClient()).from(c.table).update({ [c.partyFk]: (fd.get('party_id') as string) || null, notes: (fd.get('notes') as string) || null })
    .eq('id', String(fd.get('id'))).eq('status', 'completed')
  if (error) return { error: error.message }
  revalidatePath(c.base, 'layout'); return { message: 'Saved' }
}
