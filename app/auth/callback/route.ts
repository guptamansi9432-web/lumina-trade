import { POS_PATH } from '@/lib/navigation'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url)
  const code = searchParams.get('code'); const next = searchParams.get('next') ?? POS_PATH
  if (code) { const supabase = await createClient(); await supabase.auth.exchangeCodeForSession(code) }
  return NextResponse.redirect(`${origin}${next.startsWith('/') ? next : POS_PATH}`)
}
