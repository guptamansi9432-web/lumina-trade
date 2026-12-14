'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
type R = { error?: string; message?: string } | undefined
export async function updateProfile(_: R, fd: FormData): Promise<R> {
  const p = z.object({ full_name: z.string().trim().min(2, 'Enter your name'), email: z.string().email('Invalid email'), phone: z.string().trim().optional() }).safeParse(Object.fromEntries(fd))
  if (!p.success) return { error: p.error.issues[0].message }
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser(); if (!user) return { error: 'Not signed in' }
  const row: Record<string, any> = { full_name: p.data.full_name, phone: p.data.phone || null, updated_at: new Date().toISOString() }
  const file = fd.get('avatar')
  if (file instanceof File && file.size > 0) {
    if (!['image/jpeg', 'image/png'].includes(file.type)) return { error: 'Photo must be JPG or PNG' }
    if (file.size > 2 * 1024 * 1024) return { error: 'Photo must be under 2 MB' }
    const path = `${user.id}/${Date.now()}.${file.type === 'image/png' ? 'png' : 'jpg'}`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    if (error) return { error: error.message }
    row.avatar_url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
  }
  const { error } = await supabase.from('profiles').update(row).eq('id', user.id); if (error) return { error: error.message }
  let message = 'Profile updated'
  if (p.data.email !== user.email) { const { error: e2 } = await supabase.auth.updateUser({ email: p.data.email }); if (e2) return { error: e2.message }; message += ' — confirm the change from the email we sent' }
  revalidatePath('/', 'layout'); return { message }
}
export async function changePassword(_: R, fd: FormData): Promise<R> {
  const pw = String(fd.get('password') ?? '')
  if (pw.length < 8) return { error: 'Password must be at least 8 characters' }
  if (pw !== fd.get('confirm')) return { error: 'Passwords do not match' }
  const { error } = await (await createClient()).auth.updateUser({ password: pw })
  return error ? { error: error.message } : { message: 'Password changed' }
}
export async function updateSettings(_: R, fd: FormData): Promise<R> {
  const supabase = await createClient(), { data: me } = await supabase.from('profiles').select('role').single()
  if (!me || !['owner', 'manager'].includes(me.role)) return { error: 'Only owners and managers can change settings' }
  const rate = Number(fd.get('tax_rate') || 0); if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { error: 'Tax rate must be 0–100' }
  const { error } = await supabase.from('profiles').update({ business_name: String(fd.get('business_name') || '') || null, tax_enabled: fd.get('tax_enabled') === 'on', tax_rate: rate, allow_negative_stock: fd.get('allow_negative_stock') === 'on' }).eq('id', (await supabase.auth.getUser()).data.user!.id)
  return error ? { error: error.message } : { message: 'Settings saved' }
}
