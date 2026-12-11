import { Suspense } from 'react'
import AppShell from '@/components/AppShell'
import HeaderProfile from '@/components/HeaderProfile'
import { getAuthClaims } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const claims = await getAuthClaims()
  const fallback = (
    <div className="text-right text-sm">
      <div className="max-w-[125px] truncate font-semibold sm:max-w-none">{claims?.email ?? 'Account'}</div>
    </div>
  )
  return (
    <AppShell
      userSlot={
        <Suspense fallback={fallback}>
          <HeaderProfile userId={claims?.sub} fallbackEmail={claims?.email} />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  )
}
