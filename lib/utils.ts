const cur = process.env.NEXT_PUBLIC_CURRENCY || 'INR'
const loc = cur === 'INR' ? 'en-IN' : 'en-US'
export const money = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(loc, { style: 'currency', currency: cur }).format(Number(n ?? 0))
export const num = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString(loc)
export const fmtDate = (d: string) =>
  new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: process.env.NEXT_PUBLIC_TZ || 'UTC' })
export const moneyPlain = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(loc, { style: 'currency', currency: cur, currencyDisplay: 'code' }).format(Number(n ?? 0))
export const TZ = process.env.NEXT_PUBLIC_TZ || 'UTC'
export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
export const addDays = (s: string, n: number) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const PAGE = 20
export const qs = (o: Record<string, string | undefined>) =>
  '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][])
export const clean = (s: string) => s.replace(/[%,()*]/g, '')
