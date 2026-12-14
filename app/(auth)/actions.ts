'use server'
import { POS_PATH } from '@/lib/navigation'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

export type FormState = { error?: string; message?: string } | undefined
const email = z.string().email('Enter a valid email')
const password = z.string().min(8, 'Password must be at least 8 characters')

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ email, password: z.string().min(1) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return { error: p.error.issues[0].message }
  const { error } = await (await createClient()).auth.signInWithPassword(p.data)
  if (error) return { error: error.message }
  redirect(POS_PATH)
}
export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ full_name: z.string().min(2, 'Enter your name'), email, password }).safeParse(Object.fromEntries(fd))
  if (!p.success) return { error: p.error.issues[0].message }
  const { data, error } = await (await createClient()).auth.signUp({
    email: p.data.email, password: p.data.password, options: { data: { full_name: p.data.full_name } },
  })
  if (error) return { error: error.message }
  if (!data.session) return { message: 'Check your email to confirm your account, then log in.' }
  redirect(POS_PATH)
}
export async function forgotPassword(_: FormState, fd: FormData): Promise<FormState> {
  const p = email.safeParse(fd.get('email'))
  if (!p.success) return { error: p.error.issues[0].message }
  const origin = (await headers()).get('origin')
  const { error } = await (await createClient()).auth.resetPasswordForEmail(p.data, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  })
  if (error) return { error: error.message }
  return { message: 'If that email exists, a reset link is on its way.' }
}
export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const p = password.safeParse(fd.get('password'))
  if (!p.success) return { error: p.error.issues[0].message }
  if (fd.get('password') !== fd.get('confirm')) return { error: 'Passwords do not match' }
  const { error } = await (await createClient()).auth.updateUser({ password: p.data })
  if (error) return { error: error.message }
  redirect(POS_PATH)
}
export async function logout() {
  await (await createClient()).auth.signOut()
  redirect('/login')
}
