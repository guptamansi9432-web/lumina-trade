const cur = process.env.NEXT_PUBLIC_CURRENCY || 'INR'
const loc = cur === 'INR' ? 'en-IN' : 'en-US'
export const TZ = process.env.NEXT_PUBLIC_TZ || 'Asia/Kolkata'
export const money = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(loc, { style: 'currency', currency: cur }).format(Number(n ?? 0))
export const num = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString(loc)
export const fmtDate = (d: string) =>
  new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })
export const moneyPlain = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(loc, { style: 'currency', currency: cur, currencyDisplay: 'code' }).format(Number(n ?? 0))
export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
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
