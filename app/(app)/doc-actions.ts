'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { DOC, type Kind } from '@/lib/docs'

type R = { error?: string; message?: string } | undefined
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
const schema = z.object({
  party_id: z.string().uuid().nullable().optional(),
  new_party: z.object({ name: z.string().trim(), mobile: z.string().optional() }).nullable().optional(),
  items: z.array(z.object({ product_id: z.string().uuid('Select a product for every row'), quantity: z.coerce.number().positive('Quantity must be above 0'), unit_price: z.coerce.number().min(0) })).min(1, 'Add at least one item'),
  discount: z.coerce.number().min(0).default(0), charges: z.coerce.number().min(0).default(0), tax: z.coerce.number().min(0).default(0),
  method: z.enum(METHODS), paid: z.coerce.number().min(0), key: z.string().min(8, 'Please retry'), notes: z.string().optional(),
})

async function run(kind: Kind, fd: FormData): Promise<R> {
  const c = DOC[kind]
  let raw: unknown
  try { raw = JSON.parse(String(fd.get('payload') ?? '{}')) } catch { return { error: 'Invalid form data' } }
  const p = schema.safeParse(raw)
  if (!p.success) return { error: p.error.issues[0].message }
  const d = p.data, supabase = await createClient()
  let party = d.party_id ?? null
  if (!party && d.new_party?.name) {
    const { data, error } = await supabase.from(c.partyTable).insert({ name: d.new_party.name, mobile: d.new_party.mobile || null }).select('id').single()
    if (error) return { error: error.message }
    party = data.id
  }
  const common = { p_items: d.items, p_discount: d.discount, p_tax: d.tax, p_method: d.method, p_paid: d.paid, p_key: d.key, p_notes: d.notes || null }
  const { data: id, error } = kind === 'sale'
    ? await supabase.rpc('create_sale', { p_customer: party, ...common } as any)
    : await supabase.rpc('create_purchase', { p_supplier: party, p_charges: d.charges, ...common } as any)
  if (error) return { error: error.message }
  revalidatePath(c.base); revalidatePath('/stock'); revalidatePath('/dashboard')
  redirect(`${c.base}/${id}`)
}
export async function createSale(_: R, fd: FormData) { return run('sale', fd) }
export async function createPurchase(_: R, fd: FormData) { return run('purchase', fd) }

const kindOf = (fd: FormData): Kind | null => { const k = String(fd.get('kind')); return k === 'sale' || k === 'purchase' ? k : null }
export async function cancelDoc(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const { error } = await (await createClient()).rpc(DOC[kind].cancelRpc as any, { p_id: String(fd.get('id')) })
  if (error) return { error: error.message }
  revalidatePath(DOC[kind].base); revalidatePath('/stock'); revalidatePath('/dashboard')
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
