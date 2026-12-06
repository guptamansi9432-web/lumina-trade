'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

export type ProductState = { error?: string } | undefined
export type CategoryState = { error?: string; message?: string } | undefined

const schema = z.object({
  name: z.string().trim().min(1, 'Product name is required'),
  sku: z.string().trim().min(1, 'SKU is required'),
  category_id: z.string().uuid('Select a valid category').or(z.literal('')).optional(),
  description: z.string().optional(),
  unit: z.string().trim().min(1).default('pcs'),
  purchase_price: z.coerce.number().min(0, 'Purchase price cannot be negative'),
  selling_price: z.coerce.number().min(0, 'Selling price cannot be negative'),
  opening_stock: z.coerce.number().min(0).default(0),
  min_stock: z.coerce.number().min(0).default(0),
})

export async function createCategory(_: CategoryState, fd: FormData): Promise<CategoryState> {
  const parsed = z.object({ name: z.string().trim().min(1, 'Category name is required').max(80, 'Category name is too long') }).safeParse(Object.fromEntries(fd))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const supabase = await createClient()
  const { data: existing } = await supabase.from('categories').select('id').ilike('name', parsed.data.name).maybeSingle()
  if (existing) return { error: 'That category already exists.' }
  const { error } = await supabase.from('categories').insert({ name: parsed.data.name })
  if (error) return { error: error.code === '23505' ? 'That category already exists.' : error.message }
  revalidatePath('/stock')
  revalidatePath('/stock/new')
  return { message: 'Category added' }
}

export async function deleteCategory(_: CategoryState, fd: FormData): Promise<CategoryState> {
  const id = String(fd.get('id') || '')
  if (!id) return { error: 'Invalid category' }
  const supabase = await createClient()
  const { error } = await supabase.from('categories').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/stock')
  revalidatePath('/stock/new')
}

export async function saveProduct(_: ProductState, fd: FormData): Promise<ProductState> {
  const id = (fd.get('id') as string) || null
  const p = schema.safeParse(Object.fromEntries(fd))
  if (!p.success) return { error: p.error.issues[0].message }
  const supabase = await createClient()
  const { category_id, opening_stock, ...rest } = p.data
  const catId = category_id || null
  // opening stock is only set on create; afterwards stock changes go through the ledger
  const { error } = id
    ? await supabase.from('products').update({ ...rest, category_id: catId, updated_at: new Date().toISOString() }).eq('id', id)
    : await supabase.from('products').insert({ ...rest, opening_stock, category_id: catId })
  if (error) return { error: error.code === '23505' ? 'That SKU already exists.' : error.message }
  revalidatePath('/stock')
  redirect('/stock')
}

export async function deleteProduct(_: ProductState, fd: FormData): Promise<ProductState> {
  const supabase = await createClient()
  // soft delete keeps history intact
  const { error } = await supabase.from('products').update({ deleted_at: new Date().toISOString() }).eq('id', fd.get('id') as string)
  if (error) return { error: error.message }
  revalidatePath('/stock')
}

export async function adjustStock(_: { error?: string; message?: string } | undefined, fd: FormData) {
  const qty = Number(fd.get('qty')), type = String(fd.get('type'))
  if (!qty) return { error: 'Enter a quantity' }
  const id = String(fd.get('id'))
  const { error } = await (await createClient()).rpc('adjust_stock', { p_product: id, p_type: type, p_qty: qty, p_reason: String(fd.get('reason') ?? '') } as any)
  if (error) return { error: error.message }
  revalidatePath(`/stock/${id}`); revalidatePath('/stock'); revalidatePath('/dashboard')
  return { message: 'Stock updated' }
}
