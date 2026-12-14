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

// Supabase resolves failed requests with an error field. Check each result
// before rendering balances, loading form defaults or building an export.
export function requireResults<T extends { data: unknown; error?: unknown }[]>(results: T): T {
  for (const result of results) {
    if (result.error) throw new Error('Database query failed', { cause: result.error })
  }
  return results
}

// Use with count: 'exact' and a unique final sort column. A server can cap
// responses below our page size, so advance by the actual number returned.
export async function readAll<T>(query: {
  range(from: number, to: number): PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>
}) {
  const rows: T[] = []
  let expected: number | null = null
  do {
    const { data, error, count } = await query.range(rows.length, rows.length + 999)
    if (error || !data || count === null) throw new Error('Incomplete database response', { cause: error })
    if ((expected !== null && count !== expected) || (!data.length && rows.length < count)) {
      throw new Error('Data changed while loading the report')
    }
    expected = count
    rows.push(...data)
  } while (rows.length < expected)
  return { data: rows }
}
