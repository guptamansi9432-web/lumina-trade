import ProductForm from '@/components/ProductForm'
import { createClient } from '@/lib/supabase/server'
export default async function Page() {
  const supabase = await createClient()
  const [{ data: cats }, { data: skus }] = await Promise.all([
    supabase.from('categories').select('id, name').order('name'),
    supabase.from('products').select('sku').is('deleted_at', null),
  ])
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Add Product</h1>
      <ProductForm categories={cats ?? []} existingSkus={(skus ?? []).map((s) => s.sku)} />
    </div>
  )
}
