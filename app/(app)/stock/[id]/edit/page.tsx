import { notFound } from 'next/navigation'
import ProductForm from '@/components/ProductForm'
import { createClient } from '@/lib/supabase/server'
import { safeReturn } from '@/lib/utils'
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const [{ id }, { returnTo }] = await Promise.all([params, searchParams])
  const supabase = await createClient()
  const [{ data: product }, { data: cats }, { data: skus }] = await Promise.all([
    supabase.from('products').select('*').eq('id', id).is('deleted_at', null).single(),
    supabase.from('categories').select('id, name').order('name'),
    supabase.from('products').select('sku').is('deleted_at', null).neq('id', id),
  ])
  if (!product) notFound()
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Edit Product</h1>
      <ProductForm product={product} categories={cats ?? []} existingSkus={(skus ?? []).map((s) => s.sku)} returnTo={safeReturn(returnTo, '/stock')} />
    </div>
  )
}
