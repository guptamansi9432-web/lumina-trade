'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

export type OtherStockState = { error?: string; message?: string } | undefined

const schema = z.object({
  product_id: z.string().uuid('Select a product'),
  owner_name: z.string().trim().min(1, 'Owner name is required').max(80, 'Owner name is too long'),
  qty: z.coerce.number().positive('Quantity must be greater than 0'),
  rate: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce.number().min(0, 'Rate cannot be negative').optional()
  ),
  notes: z.string().trim().optional(),
})

export async function addOtherStock(_: OtherStockState, fd: FormData): Promise<OtherStockState> {
  const parsed = schema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_other_stock', {
    p_product: parsed.data.product_id,
    p_owner: parsed.data.owner_name,
    p_qty: parsed.data.qty,
    p_rate: parsed.data.rate ?? null,
    p_notes: parsed.data.notes || null,
  } as any)
  if (error) return { error: error.message }

  revalidatePath('/other-stock')
  revalidatePath('/stock')
  return { message: 'Added to Other Stock' }
}

export async function removeOtherStock(_: OtherStockState, fd: FormData): Promise<OtherStockState> {
  const id = String(fd.get('id') || '')
  if (!id) return { error: 'Invalid record' }
  const supabase = await createClient()
  const { error } = await supabase
    .from('other_stock')
    .update({ status: 'removed' })
    .eq('id', id)
  if (error) return { error: error.message }

  revalidatePath('/other-stock')
  revalidatePath('/stock')
}
