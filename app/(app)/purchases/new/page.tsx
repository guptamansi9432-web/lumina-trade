import DocForm from '@/components/DocForm'
import { createClient } from '@/lib/supabase/server'
import { createPurchase } from '../../doc-actions'
export default async function Page() {
  const supabase = await createClient()
  const [{ data: parties }, { data: products }, { data: profile }] = await Promise.all([
    supabase.from('suppliers').select('id,name').is('deleted_at', null).order('name'),
    supabase.from('products').select('id,name,sku,unit,selling_price,purchase_price,current_stock').is('deleted_at', null).order('name'),
    supabase.from('profiles').select('role,tax_enabled,tax_rate').single(),
  ])
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Create New Purchase</h1>
    <DocForm kind="purchase" parties={parties ?? []} products={(products ?? []) as any} taxEnabled={!!profile?.tax_enabled} taxRate={Number(profile?.tax_rate ?? 0)}
      canEditPrice={profile?.role !== 'staff'} action={createPurchase} /></div>
}
