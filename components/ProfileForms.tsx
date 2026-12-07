'use client'
import { useActionState } from 'react'
import { Upload } from 'lucide-react'
import { updateProfile, changePassword, updateSettings } from '@/app/(app)/profile/actions'
const Msg = ({ s }: { s: any }) => s?.error ? <p className="text-sm text-red-600 dark:text-red-400">{s.error}</p> : s?.message ? <p className="text-sm text-green-700 dark:text-green-400">{s.message}</p> : null
export function ProfileForm({ p, email }: { p: Record<string, any>; email: string }) {
  const [s, fa, pending] = useActionState(updateProfile, undefined)
  return (<form action={fa} className="card p-6"><h2 className="text-lg font-bold">Account Information</h2><p className="mb-4 text-sm text-slate-500 dark:text-slate-400">Update your personal details and contact information.</p>
    <div className="mb-4 flex flex-wrap items-center gap-4">{p.avatar_url ? <img src={p.avatar_url} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="h-20 w-20 rounded-full bg-brand-soft" />}
      <div><div className="font-semibold">Profile Picture</div><div className="mb-2 text-sm text-slate-500 dark:text-slate-400">JPG or PNG, square aspect ratio recommended.</div>
        <label className="btn-outline cursor-pointer"><Upload size={16} />Change Photo<input type="file" name="avatar" accept="image/png,image/jpeg" className="hidden" /></label></div></div>
    <div className="space-y-4"><div><label className="label">Full Name</label><input name="full_name" defaultValue={p.full_name ?? ''} className="input" /></div>
      <div className="grid gap-4 sm:grid-cols-2"><div><label className="label">Email Address</label><input name="email" type="email" defaultValue={email} className="input" /></div>
        <div><label className="label">Mobile Number</label><input name="phone" defaultValue={p.phone ?? ''} className="input" /></div></div></div>
    <div className="mt-4 flex items-center justify-end gap-3 border-t pt-4"><Msg s={s} /><button className="btn" disabled={pending}>Save Changes</button></div></form>)
}
export function PasswordForm() {
  const [s, fa, pending] = useActionState(changePassword, undefined)
  return (<form action={fa} className="card space-y-4 p-6"><h2 className="text-lg font-bold">Change Password</h2>
    <div className="grid gap-4 sm:grid-cols-2"><div><label className="label">New password</label><input name="password" type="password" className="input" /></div>
      <div><label className="label">Confirm password</label><input name="confirm" type="password" className="input" /></div></div>
    <div className="flex items-center justify-end gap-3"><Msg s={s} /><button className="btn" disabled={pending}>Update Password</button></div></form>)
}
export function SettingsForm({ p }: { p: Record<string, any> }) {
  const [s, fa, pending] = useActionState(updateSettings, undefined)
  return (<form action={fa} className="card space-y-4 p-6"><h2 className="text-lg font-bold">Business Settings</h2>
    <div><label className="label">Business name (shown on invoices)</label><input name="business_name" defaultValue={p.business_name ?? ''} className="input" /></div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="tax_enabled" defaultChecked={p.tax_enabled} />Apply tax on sales &amp; purchases</label>
    <div className="sm:max-w-40"><label className="label">Tax rate (%)</label><input name="tax_rate" type="number" step="0.01" defaultValue={p.tax_rate} className="input" /></div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allow_negative_stock" defaultChecked={p.allow_negative_stock} />Allow negative inventory (sales may exceed available stock)</label>
    <div className="flex items-center justify-end gap-3"><Msg s={s} /><button className="btn" disabled={pending}>Save Settings</button></div></form>)
}
