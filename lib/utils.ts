const cur = process.env.NEXT_PUBLIC_CURRENCY || 'INR'
const loc = cur === 'INR' ? 'en-IN' : 'en-US'
export const TZ = process.env.NEXT_PUBLIC_TZ || 'Asia/Kolkata'
const currencyFormat = new Intl.NumberFormat(loc, { style: 'currency', currency: cur })
const dateTimeFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })
export const money = (n: number | string | null | undefined) => currencyFormat.format(Number(n ?? 0))
export const num = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString(loc)
export const fmtDate = (d: string) =>
  dateTimeFormat.format(new Date(d))
export const moneyPlain = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(loc, { style: 'currency', currency: cur, currencyDisplay: 'code' }).format(Number(n ?? 0))
export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
export const dateStr = (d: string) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ })
export const nowTimeStr = () => new Date().toLocaleTimeString('en-GB', { hour12: false, timeZone: TZ })
export const addDays = (s: string, n: number) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const PAGE = 20
export const PAGE_SIZES = [10, 20, 50, 100] as const
export const pageSize = (v?: string) => {
  const n = Number(v)
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : PAGE
}
export const qs = (o: Record<string, string | undefined>) =>
  '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][])
export const clean = (s: string) => s.replace(/[%,()*]/g, '')
export const safeReturn = (v: unknown, base: `/${string}`) =>
  typeof v === 'string' && (v === base || v.startsWith(`${base}?`)) && !/[\r\n\\]/.test(v) ? v : base
export const normPhone = (v?: string | null) => {
  const s = (v ?? '').trim()
  if (!s) return null
  const d = s.replace(/\D/g, '')
  if (d.length >= 10) return d.slice(-10)
  if (d.length >= 7) return d
  return s.toLowerCase()
}
export const generateSku = (name: string) => {
  const cleaned = name
    .replace(/\/-/g, ' ')
    .replace(/[^a-zA-Z0-9.\s]+/g, ' ')
    .trim()
  if (!cleaned) return ''
  const rawTokens = cleaned.split(/\s+/).filter(Boolean).map((t) => t.replace(/^\.+|\.+$/g, '')).filter(Boolean)
  const words = rawTokens.filter((t) => /^[a-zA-Z]+$/.test(t))
  const nums = rawTokens.filter((t) => /\d/.test(t)).map((t) => t.toUpperCase())
  const prefix =
    words.length >= 2
      ? words.slice(0, 5).map((w) => w[0].toUpperCase()).join('')
      : words.length === 1
        ? words[0].slice(0, 3).toUpperCase()
        : ''
  const parts = [prefix, ...nums].filter(Boolean)
  if (parts.length) return parts.join('-')
  return rawTokens.slice(0, 4).join('-').toUpperCase()
}
export const uniqueSku = (base: string, existing: Iterable<string>) => {
  const cleanBase = base.trim()
  if (!cleanBase) return ''
  const taken = new Set(Array.from(existing, (s) => s.trim().toLowerCase()).filter(Boolean))
  if (!taken.has(cleanBase.toLowerCase())) return cleanBase
  let i = 2
  while (taken.has(`${cleanBase}-${i}`.toLowerCase())) i += 1
  return `${cleanBase}-${i}`
}

export function validPeriod(from: string, to: string) {
  return from <= to && [from, to].every((day) => {
    const date = new Date(day + 'T00:00:00Z')
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(date.getTime()) && date.toISOString().startsWith(day)
  })
}
