import { createClient } from '@/lib/supabase/server'

export default async function HeaderProfile({
  userId,
  fallbackEmail,
}: {
  userId?: string
  fallbackEmail?: string
}) {
  const supabase = await createClient()
  const { data: profile } = userId
    ? await supabase.from('profiles').select('full_name, role, avatar_url').eq('id', userId).single()
    : { data: null }
  const name = profile?.full_name ?? fallbackEmail ?? 'Account'
  const role = profile?.role
  const avatarUrl = profile?.avatar_url

  return (
    <>
      <div className="text-right text-sm">
        <div className="max-w-[125px] truncate font-semibold sm:max-w-none">{name}</div>
        {role && <div className="text-xs capitalize text-slate-500 dark:text-slate-400">{role}</div>}
      </div>
      {avatarUrl && <img src={avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />}
    </>
  )
}
