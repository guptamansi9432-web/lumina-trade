import ProductForm from '@/components/ProductForm'
import { createClient } from '@/lib/supabase/server'
export default async function Page() {
  const { data } = await (await createClient()).from('categories').select('name').order('name')
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Add Product</h1><ProductForm categories={data?.map((c) => c.name) ?? []} /></div>
}
