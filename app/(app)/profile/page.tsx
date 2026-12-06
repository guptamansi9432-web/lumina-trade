import Link from 'next/link'
import { Receipt, ArrowRight } from 'lucide-react'
import { createClient, getAuthClaims } from '@/lib/supabase/server'
import { money, todayStr } from '@/lib/utils'
import { ProfileForm, PasswordForm, SettingsForm } from '@/components/ProfileForms'
export default async function Profile() {
  const [claims, supabase] = await Promise.all([getAuthClaims(), createClient()])
  const [{ data: p }, { data: ex }] = await Promise.all([
    claims ? supabase.from('profiles').select('*').eq('id', claims.sub).single() : Promise.resolve({ data: null }),
    supabase.from('expenses').select('amount').eq('status', 'active').gte('expense_date', todayStr().slice(0, 7) + '-01'),
  ])
  const month = (ex ?? []).reduce((s, e) => s + Number(e.amount), 0)
  return (<div className="max-w-4xl space-y-6"><h1 className="text-2xl font-bold">Profile</h1><ProfileForm p={p ?? {}} email={claims?.email ?? ''} />
    <div className="card flex items-center justify-between p-5"><div className="flex items-center gap-4"><div className="rounded-lg bg-brand-soft p-3 text-brand"><Receipt /></div>
      <div><div className="font-bold">Expense Management</div><div className="text-sm text-slate-500 dark:text-slate-400">Review operational spending, log shipping receipts, and monitor monthly budgets ({money(month)} this month).</div></div></div>
      <Link href="/expenses" className="btn-outline">Open Expenses <ArrowRight size={16} /></Link></div>
    <SettingsForm p={p ?? {}} /><PasswordForm /></div>)
}
