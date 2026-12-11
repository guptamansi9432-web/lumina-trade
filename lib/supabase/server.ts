import { cache } from 'react'
import { createServerClient, type SetAllCookies } from '@supabase/ssr'
import { cookies } from 'next/headers'

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new Error('Request to database timed out. Please retry.')), 15000)
  const parent = init?.signal
  const onAbort = () => ctrl.abort(parent?.reason)
  if (parent) {
    if (parent.aborted) ctrl.abort(parent.reason)
    else parent.addEventListener('abort', onAbort, { once: true })
  }
  try {
    return await fetch(input, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', onAbort)
  }
}

export async function createClient() {
  const store = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { fetch: fetchWithTimeout },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: Parameters<SetAllCookies>[0]) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)) } catch {} },
    },
  })
}

export const getAuthClaims = cache(async () => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  return data?.claims ?? null
})
