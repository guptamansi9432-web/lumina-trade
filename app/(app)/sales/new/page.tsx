import PosSaleForm from '@/components/PosSaleForm'
import { createClient } from '@/lib/supabase/server'

export default async function Page() {
  const supabase = await createClient()
  const [{ data: parties }, { data: products }, { data: categories }, { data: best }, { data: profile }] = await Promise.all([
    supabase.from('customers').select('id,name,mobile,advance_balance').is('deleted_at', null).order('name'),
    supabase
      .from('products')
      .select('id,name,sku,unit,selling_price,purchase_price,current_stock,min_stock,stock_status,category_id')
      .is('deleted_at', null)
      .order('name'),
    supabase.from('categories').select('id,name').order('name'),
    supabase.rpc('best_selling', { p_limit: 24 }),
    supabase.from('profiles').select('role,tax_enabled,tax_rate,allow_negative_stock').single(),
  ])

  const frequentIds = (best ?? []).map((b: any) => b.product_id as string)

  return (
    <PosSaleForm
      parties={(parties ?? []) as any}
      products={(products ?? []) as any}
      categories={(categories ?? []) as any}
      frequentIds={frequentIds}
      taxEnabled={!!profile?.tax_enabled}
      taxRate={Number(profile?.tax_rate ?? 0)}
      canEditPrice={profile?.role !== 'staff'}
      allowNegativeStock={!!profile?.allow_negative_stock}
    />
  )
}
