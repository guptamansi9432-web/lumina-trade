import AppShell from '@/components/AppShell'
import { createClient, getAuthClaims } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const claims = await getAuthClaims()
  const supabase = await createClient()
  const { data: profile } = claims
    ? await supabase.from('profiles').select('full_name, role, avatar_url').eq('id', claims.sub).single()
    : { data: null }
  return (
    <AppShell
      name={profile?.full_name ?? claims?.email ?? 'Account'}
      role={profile?.role}
      avatarUrl={profile?.avatar_url}
    >
      {children}
    </AppShell>
  )
}
