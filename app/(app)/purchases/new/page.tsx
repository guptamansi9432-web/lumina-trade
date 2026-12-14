import DocForm from '@/components/DocForm'
import { createClient } from '@/lib/supabase/server'
import { createPurchase } from '../../doc-actions'
export default async function Page() {
  const supabase = await createClient()
  const { data: profile } = await supabase.from('profiles').select('role,tax_enabled,tax_rate').single().throwOnError()
  return <div className="space-y-4"><h1 className="text-2xl font-bold">Create New Purchase</h1>
    <DocForm kind="purchase" parties={[]} products={[]} taxEnabled={!!profile?.tax_enabled} taxRate={Number(profile?.tax_rate ?? 0)}
      canEditPrice={profile?.role !== 'staff'} action={createPurchase} /></div>
}
