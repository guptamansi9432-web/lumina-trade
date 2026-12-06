'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { PARTY, type PartyKind } from '@/lib/docs'
type R = { error?: string } | undefined
const kindOf = (fd: FormData) => { const k = String(fd.get('kind')); return k in PARTY ? (k as PartyKind) : null }
const schema = z.object({ name: z.string().trim().min(1, 'Name is required'), mobile: z.string().trim().optional(), email: z.string().trim().email('Invalid email').or(z.literal('')).optional(), address: z.string().optional() })

export async function saveParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const p = schema.safeParse(Object.fromEntries(fd)); if (!p.success) return { error: p.error.issues[0].message }
  const id = String(fd.get('id') || ''), supabase = await createClient()
  const row = { name: p.data.name, mobile: p.data.mobile || null, email: p.data.email || null, address: p.data.address || null }
  const { error } = id ? await supabase.from(kind).update(row).eq('id', id) : await supabase.from(kind).insert(row)
  if (error) return { error: error.message }
  revalidatePath(PARTY[kind].base); redirect(PARTY[kind].base)
}
export async function deleteParty(_: R, fd: FormData): Promise<R> {
  const kind = kindOf(fd); if (!kind) return { error: 'Invalid request' }
  const c = PARTY[kind], id = String(fd.get('id')), supabase = await createClient()
  const { data } = await supabase.from(c.docTable).select('total, paid_amount').eq(c.fk, id).eq('status', 'completed')
  const out = (data ?? []).reduce((s, r) => s + Number(r.total) - Number(r.paid_amount), 0)
  if (out > 0) return { error: 'Cannot delete: outstanding balance exists' }
  const { error } = await supabase.from(kind).update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(c.base)
}
