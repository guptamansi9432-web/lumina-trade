import Sidebar from '@/components/Sidebar'
import ThemeToggle from '@/components/ThemeToggle'
import { createClient, getAuthClaims } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const claims = await getAuthClaims()
  const supabase = await createClient()
  const { data: profile } = claims
    ? await supabase.from('profiles').select('full_name, role, avatar_url').eq('id', claims.sub).single()
    : { data: null }
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1">
        <header className="print:hidden flex items-center justify-end gap-3 border-b border-slate-200 bg-white px-8 py-3 dark:border-slate-800 dark:bg-slate-900">
          <ThemeToggle />
          <div className="text-right text-sm"><div className="font-semibold">{profile?.full_name ?? claims?.email}</div>
            <div className="text-xs capitalize text-slate-500 dark:text-slate-400">{profile?.role}</div></div>
          {profile?.avatar_url && <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />}
        </header>
        <div className="p-8">{children}</div>
      </main>
    </div>
  )
}
