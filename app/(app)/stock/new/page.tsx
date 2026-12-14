import ProductForm from '@/components/ProductForm'
import { requireResults, createClient } from '@/lib/supabase/server'
export default async function Page() {
  const supabase = await createClient()
  const [{ data: cats }, { data: existing }] = await Promise.all([
    supabase.from('categories').select('id, name').order('name'),
    supabase.from('products').select('id, name, sku, current_stock, unit, selling_price').is('deleted_at', null).order('name'),
  ]).then(requireResults)
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Add Product</h1>
      <ProductForm categories={cats ?? []} existingProducts={(existing ?? []) as any} />
    </div>
  )
}
