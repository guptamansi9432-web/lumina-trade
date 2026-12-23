import Link from 'next/link'
import { PAGE, qs } from '@/lib/utils'
import PageSizeSelect from '@/components/PageSizeSelect'
const tone: Record<string, string> = {
  paid: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  active: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  partial: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  unpaid: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  cancelled: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
}
export const StatusBadge = ({ s }: { s: string }) => <span className={`badge capitalize ${tone[s] ?? 'bg-slate-100 dark:bg-slate-800'}`}>{s}</span>
export const TypeBadge = ({ t }: { t: string }) => {
  const c = t.includes('sale') ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
    : t.includes('purchase') ? 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300'
    : t === 'expense' ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
  return <span className={`badge capitalize ${c}`}>{t.replace('_', ' ')}</span>
}
export function Pager({ page, total, size, params, unit }: { unit?: 'dates'; page: number; total: number; size: number; params: Record<string, string | undefined> }) {
  const from = total ? (page - 1) * size + 1 : 0, to = Math.min(page * size, total)
  const sizeParam = size !== PAGE ? String(size) : undefined
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
      <div className="flex flex-wrap items-center gap-3">
        <span>Showing {from}-{to} of {total}{unit && ' ' + unit}</span>
        <PageSizeSelect unit={unit} size={size} params={params} />
      </div>
      <div className="flex gap-2">
        {page > 1 && <Link className="btn-outline" href={qs({ ...params, page: String(page - 1), size: sizeParam })}>Previous</Link>}
        {page * size < total && <Link className="btn-outline" href={qs({ ...params, page: String(page + 1), size: sizeParam })}>Next</Link>}
      </div>
    </div>
  )
}
export const Th = ({ children, right }: { children: React.ReactNode; right?: boolean }) => <th className={`px-4 py-3 font-medium ${right ? 'text-right' : ''}`}>{children}</th>
export const Empty = ({ cols, text = 'Nothing found' }: { cols: number; text?: string }) => <tr><td colSpan={cols} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">{text}</td></tr>
