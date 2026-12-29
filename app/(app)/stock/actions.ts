'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { barcode, productRow } from '@/lib/import-products'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { PRODUCT_UNITS } from '@/lib/units'
import { generateSku, safeReturn, uniqueSku } from '@/lib/utils'

export type ProductState = { error?: string } | undefined
export type CategoryState = { error?: string; message?: string } | undefined

const schema = z.object({
  name: z.string().trim().min(1, 'Product name is required'),
  sku: z.string().trim().optional().default(''),
  category_id: z.string().uuid('Select a valid category').or(z.literal('')).optional(),
  barcode: barcode.transform(value => value || null),
  image_url: z.string().max(80000).regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/, 'Wait for the photo to finish loading').or(z.string().url().startsWith('https://')).or(z.literal('')).transform(value => value || null),
  description: z.string().optional(),
  unit: z
    .string()
    .trim()
    .refine((v) => !/\d/.test(v), 'Unit cannot contain numbers (pick pcs, pack, box, etc.)')
    .pipe(z.enum(PRODUCT_UNITS, { message: 'Select a valid unit' })),
  purchase_price: z.coerce.number().min(0, 'Purchase price cannot be negative'),
  selling_price: z.coerce.number().min(0, 'Selling price cannot be negative'),
  opening_stock: z.coerce.number().min(0).default(0),
  current_stock: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().finite('Enter a valid stock quantity').optional()),
  stock_reason: z.string().trim().optional(),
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
  const { data: linked } = await supabase.from('products').select('id').eq('category_id', id).limit(1).maybeSingle()
  if (linked) return { error: 'Cannot delete category: it contains products.' }
  const { error } = await supabase.from('categories').delete().eq('id', id)
  if (error) return { error: error.code === '23503' ? 'Cannot delete category: it contains products.' : error.message }
  revalidatePath('/stock')
  revalidatePath('/stock/new')
}

export async function saveProduct(_: ProductState, fd: FormData): Promise<ProductState> {
  const result = await persistProduct(fd, (fd.get('id') as string) || null)
  if ('error' in result) return { error: result.error }
  redirect(safeReturn(fd.get('returnTo'), '/stock'))
}

export async function createPurchaseProduct(fd: FormData) {
  // Only the purchase ledger should add the received quantity.
  fd.set('opening_stock', '0')
  fd.set('image_url', '')
  return persistProduct(fd, null)
}

async function persistProduct(fd: FormData, id: string | null) {
  const p = schema.safeParse(Object.fromEntries(fd))
  if (!p.success) return { error: p.error.issues[0].message }
  const supabase = await createClient()
  const { category_id, opening_stock, current_stock, stock_reason, sku: rawSku, ...rest } = p.data
  let sku = rawSku.trim()
  if (!sku) {
    let q = supabase.from('products').select('sku').is('deleted_at', null)
    if (id) q = q.neq('id', id)
    const { data: skus } = await q
    sku = uniqueSku(generateSku(rest.name), (skus ?? []).map((s) => s.sku))
    if (!sku) return { error: 'SKU is required' }
  }
  const catId = category_id || null

  if (id) {
    const [{ data: existing, error: fetchErr }, { data: prof }] = await Promise.all([
      supabase.from('products').select('current_stock').eq('id', id).maybeSingle(),
      supabase.from('profiles').select('allow_negative_stock').maybeSingle(),
    ])
    if (fetchErr || !existing) return { error: fetchErr?.message ?? 'Product not found' }
    if (typeof current_stock === 'number' && current_stock < 0 && !prof?.allow_negative_stock) {
      return { error: 'Stock cannot be negative (enable negative inventory in Profile settings if needed).' }
    }

    const { error } = await supabase
      .from('products')
      .update({ ...rest, sku, category_id: catId, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) return { error: error.code === '23505' ? 'That SKU or barcode already exists.' : error.message }

    if (typeof current_stock === 'number') {
      const delta = Number((current_stock - Number(existing.current_stock)).toFixed(3))
      if (delta !== 0) {
        const { error: adjErr } = await supabase.rpc('adjust_stock', {
          p_product: id,
          p_type: 'adjustment',
          p_qty: delta,
          p_reason: stock_reason || 'Updated from Edit Product',
        } as any)
        if (adjErr) return { error: adjErr.message }
      }
    }
    revalidatePath(`/stock/${id}`)
    revalidatePath('/dashboard')
    revalidatePath('/history')
  } else {
    // opening stock is only set on create; afterwards stock changes go through the ledger
    const { data: product, error } = await supabase.from('products')
      .insert({ ...rest, sku, opening_stock, category_id: catId })
      .select('id,name,sku,unit,selling_price,purchase_price,current_stock').single()
    if (error) return { error: error.code === '23505' ? 'That SKU or barcode already exists.' : error.message }
    revalidatePath('/stock')
    return { product }
  }

  revalidatePath('/stock')
  return { product: null }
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

export async function importProducts(rows: unknown) {
  const parsed = z.array(productRow).min(1).max(500).safeParse(rows)
  if (!parsed.success) return { error: 'Check the product fields and import up to 500 rows.' }
  const { data, error } = await (await createClient()).rpc('import_products', { p_rows: parsed.data })
  if (error) return { error: error.code === '23505' ? 'An SKU or barcode already exists. No rows were imported.' : error.message }
  revalidatePath('/stock', 'layout')
  revalidatePath('/dashboard')
  revalidatePath('/sales/new')
  return { count: Number(data) }
}
