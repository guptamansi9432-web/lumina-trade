import { POS_PATH } from '@/lib/navigation'
import { createServerClient, type SetAllCookies } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
const PUBLIC = ['/login', '/register', '/forgot-password', '/reset-password', '/auth']
export async function updateSession(req: NextRequest) {
  const path = req.nextUrl.pathname
  const isPublic = PUBLIC.some((p) => path.startsWith(p))
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    if (isPublic) return NextResponse.next()
    return NextResponse.redirect(new URL('/login', req.url))
  }

  let res = NextResponse.next({ request: req })
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: Parameters<SetAllCookies>[0]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
      },
    },
  })
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims
  if (!claims && !isPublic) return NextResponse.redirect(new URL('/login', req.url))
  if (claims && (path === '/' || path === '/login' || path === '/register')) {
    const redirect = NextResponse.redirect(new URL(POS_PATH, req.url))
    for (const cookie of res.cookies.getAll()) redirect.cookies.set(cookie)
    return redirect
  }
  return res
}
