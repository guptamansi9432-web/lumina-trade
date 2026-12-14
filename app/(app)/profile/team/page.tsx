import Link from 'next/link'
import { createClient, requireResults } from '@/lib/supabase/server'
import Team from './Team'

export default async function Page() {
  const db = await createClient()
  const [{data:me},{data:members},{data:counts}] = await Promise.all([
    db.from('profiles').select('id,role').single(),
    db.from('inventory_members').select('*'),
    db.from('inventory_counts').select('*,products(name,unit)').order('created_at',{ascending:false}),
  ]).then(requireResults)
  if (!me) throw new Error('Profile unavailable')
  return <div className="max-w-4xl space-y-5">
    <Link className="text-sm text-brand" href="/profile">← Profile</Link>
    <h1 className="text-2xl font-bold">Inventory team</h1>
    <p className="text-sm">Share your account ID with the owner to request access. Verify the ID before granting access.</p>
    <code className="block break-all">{me.id}</code>
    <Team id={me.id} owner={me.role==='owner'} members={members ?? []} counts={counts ?? []} />
  </div>
}
