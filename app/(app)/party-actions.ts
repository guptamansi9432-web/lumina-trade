'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { PARTY, type PartyKind } from '@/lib/docs'
type R = { error?: string; message?: string } | undefined
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
const kindOf = (fd: FormData) => { const k = String(fd.get('kind')); return k in PARTY ? (k as PartyKind) : null }
const schema = z.object({ name: z.string().trim().min(1, 'Name is required'), mobile: z.string().trim().optional(), email: z.string().trim().email('Invalid email').or(z.literal('')).optional(), address: z.string().optional() })

export async function saveParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const p = schema.safeParse(Object.fromEntries(fd)); if (!p.success) return { error: p.error.issues[0].message }
  const id = String(fd.get('id') || ''), supabase = await createClient()
  const row = { name: p.data.name, mobile: p.data.mobile || null, email: p.data.email || null, address: p.data.address || null }
  const { error } = id ? await supabase.from(kind).update(row).eq('id', id) : await supabase.from(kind).insert(row)
  if (error) return { error: error.message }
  revalidatePath(PARTY[kind].base); redirect(PARTY[kind].base)
}
export async function deleteParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const c = PARTY[kind], id = String(fd.get('id')), supabase = await createClient()
  const { data } = await supabase.from(c.docTable).select('total, paid_amount').eq(c.fk, id).eq('status', 'completed')
  const out = (data ?? []).reduce((s, r) => s + Number(r.total) - Number(r.paid_amount), 0)
  if (out > 0) return { error: 'Cannot delete: outstanding balance exists' }
  if (kind === 'customers') {
    const { data: cust } = await supabase.from('customers').select('advance_balance').eq('id', id).maybeSingle()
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
  if (!(amount > 0) || !METHODS.includes(method as any)) return { error: 'Enter a valid advance amount' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_customer_advance', {
    p_customer: customerId,
    p_amount: amount,
    p_method: method,
    p_notes: notes || null,
  } as any)
  if (error) return { error: error.message }
  revalidatePath('/customers')
  revalidatePath(`/customers/${customerId}`)
  revalidatePath('/sales/new')
  revalidatePath('/dashboard')
  return { message: 'Advance added' }
}
