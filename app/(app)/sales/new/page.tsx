import { visionEnabled } from '@/lib/sale-vision'
import PosSaleForm from '@/components/PosSaleForm'
import { createClient, requireResults } from '@/lib/supabase/server'

export default async function Page() {
  const db = await createClient()
  const [{ data: categories }, { data: best }, { data: profile }] = await Promise.all([
    db.from('categories').select('id,name').order('name'),
    db.rpc('best_selling', { p_limit: 24 }),
    db.from('profiles').select('role,tax_enabled,tax_rate,allow_negative_stock').single(),
  ]).then(requireResults)
  const ids: string[] = (best ?? []).map((b: { product_id: string }) => b.product_id)
  const { data } = ids.length ? await db.from('products')
    .select('id,name,sku,barcode,unit,selling_price,purchase_price,current_stock,min_stock,stock_status,category_id,image_url')
    .is('deleted_at', null).in('id', ids).throwOnError() : { data: [] }
  const frequent = data.sort((a,b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  return <PosSaleForm vision={await visionEnabled()} products={frequent} categories={categories ?? []}
    taxEnabled={!!profile?.tax_enabled} taxRate={Number(profile?.tax_rate ?? 0)}
    canEditPrice={profile?.role !== 'staff'} allowNegativeStock={!!profile?.allow_negative_stock} />
}
