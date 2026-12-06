import { notFound } from 'next/navigation'
import ProductForm from '@/components/ProductForm'
import { createClient } from '@/lib/supabase/server'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const [{ data: product }, { data: cats }] = await Promise.all([
    supabase.from('products').select('*, categories(name)').eq('id', id).is('deleted_at', null).single(),
    supabase.from('categories').select('name').order('name'),
  ])
  if (!product) notFound()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Edit Product</h1><ProductForm product={product} categories={cats?.map((c) => c.name) ?? []} /></div>
}
