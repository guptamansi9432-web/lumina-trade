'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
type R = { error?: string } | undefined
const schema = z.object({ name: z.string().trim().min(1, 'Expense name is required'), amount: z.coerce.number().positive('Amount must be above 0'),
  category: z.string().trim().optional(), description: z.string().optional(), expense_date: z.string().min(1, 'Date is required'), expense_time: z.string().min(1, 'Time is required'),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']) })
export async function saveExpense(_: R, fd: FormData): Promise<R> {
  const p = schema.safeParse(Object.fromEntries(fd)); if (!p.success) return { error: p.error.issues[0].message }
  const supabase = await createClient(), id = String(fd.get('id') || '')
  let category_id: string | null = null
  if (p.data.category) {
    const { data: c } = await supabase.from('expense_categories').select('id').ilike('name', p.data.category).maybeSingle()
    category_id = c?.id ?? (await supabase.from('expense_categories').insert({ name: p.data.category }).select('id').single()).data?.id ?? null
  }
  const { category, ...rest } = p.data
  const row = { ...rest, description: rest.description || null, category_id }
  const { data, error } = id ? await supabase.from('expenses').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id).select('id').single()
    : await supabase.from('expenses').insert(row).select('id').single()
  if (error) return { error: error.message }
  await supabase.from('audit_logs').insert({ action: id ? 'update' : 'create', entity: 'expense', entity_id: data.id, details: { amount: p.data.amount } })
  revalidatePath('/expenses'); revalidatePath('/dashboard'); redirect('/expenses')
}
export async function cancelExpense(_: R, fd: FormData): Promise<R> {
  const supabase = await createClient(), id = String(fd.get('id'))
  const { error } = await supabase.from('expenses').update({ status: 'cancelled' }).eq('id', id)
  if (error) return { error: error.message }
  await supabase.from('audit_logs').insert({ action: 'cancel', entity: 'expense', entity_id: id })
  revalidatePath('/expenses'); revalidatePath('/dashboard')
}
