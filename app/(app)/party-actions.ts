'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { PARTY, type PartyKind } from '@/lib/docs'
type R = { error?: string; message?: string } | undefined
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
const kindOf = (fd: FormData) => { const k = String(fd.get('kind')); return Object.hasOwn(PARTY, k) ? (k as PartyKind) : null }
const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  mobile: z.string().trim().optional(),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional(),
  address: z.string().optional(),
  advance_amount: z.preprocess(
    (v) => (v === '' || v == null ? 0 : v),
    z.coerce.number().min(0, 'Advance amount cannot be negative')
  ),
  advance_method: z.enum(METHODS).optional().default('cash'),
  advance_notes: z.string().trim().optional(),
})

export async function saveParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const p = schema.safeParse(Object.fromEntries(fd)); if (!p.success) return { error: p.error.issues[0].message }
  const id = String(fd.get('id') || ''), supabase = await createClient()
  const row = { name: p.data.name, mobile: p.data.mobile || null, email: p.data.email || null, address: p.data.address || null }
  if (kind === 'customers' && p.data.advance_amount > 0) {
    const { error: advErr } = await supabase.rpc('add_customer_advance', {
      p_customer: id || null,
      p_request_id: fd.get('request_id'),
      p_details: row,
      p_amount: p.data.advance_amount,
      p_method: p.data.advance_method,
      p_notes: p.data.advance_notes || (id ? 'Added on Edit Customer' : 'Initial advance'),
    })
    if (advErr) return { error: advErr.message }
    revalidatePath('/customers', 'layout')
    revalidatePath('/sales/new')
    revalidatePath('/dashboard')
  } else {
    const query = supabase.from(kind)
    const { error } = await (id ? query.update(row).eq('id', id) : query.insert(row))
    if (error) return { error: error.message }
  }

  revalidatePath(PARTY[kind].base); redirect(PARTY[kind].base)
}
export async function deleteParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const c = PARTY[kind], id = String(fd.get('id')), supabase = await createClient()
  const { data, error: lookupError } = await supabase.from(c.docTable).select('id')
    .eq(c.fk, id).eq('status', 'completed').in('payment_status', ['partial', 'unpaid']).limit(1)
  if (lookupError) return { error: 'Unable to verify outstanding balance' }
  if (data?.length) return { error: 'Cannot delete: outstanding balance exists' }
  if (kind === 'customers') {
    const { data: cust, error: advanceError } = await supabase.from('customers').select('advance_balance').eq('id', id).maybeSingle()
    if (advanceError || !cust) return { error: 'Unable to verify customer balance' }
    if (Number(cust?.advance_balance ?? 0) > 0) return { error: 'Cannot delete: customer has active advance balance' }
  }
  const { error } = await supabase.from(kind).update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(c.base)
}

export async function addCustomerAdvance(_: R, fd: FormData): Promise<R> {
  const customerId = String(fd.get('customer_id') || '')
  const amount = Number(fd.get('amount'))
  const method = String(fd.get('method') || 'cash')
  const notes = String(fd.get('notes') || '').trim()
  if (!customerId) return { error: 'Invalid customer' }
  if (!(amount > 0) || !z.enum(METHODS).safeParse(method).success) return { error: 'Enter a valid advance amount' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_customer_advance', {
    p_customer: customerId,
    p_request_id: fd.get('request_id'),
    p_amount: amount,
    p_method: method,
    p_notes: notes || null,
  })
  if (error) return { error: error.message }
  revalidatePath('/customers')
  revalidatePath(`/customers/${customerId}`)
  revalidatePath('/sales/new')
  revalidatePath('/dashboard')
  return { message: 'Advance added' }
}
