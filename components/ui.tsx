import Link from 'next/link'
import { qs } from '@/lib/utils'
const tone: Record<string, string> = {
  paid: 'bg-green-100 text-green-800', completed: 'bg-green-100 text-green-800', active: 'bg-green-100 text-green-800',
  partial: 'bg-amber-100 text-amber-800', unpaid: 'bg-red-100 text-red-800', cancelled: 'bg-slate-200 text-slate-600',
}
export const StatusBadge = ({ s }: { s: string }) => <span className={`badge capitalize ${tone[s] ?? 'bg-slate-100'}`}>{s}</span>
export const TypeBadge = ({ t }: { t: string }) => {
  const c = t.includes('sale') ? 'bg-green-100 text-green-800' : t.includes('purchase') ? 'bg-violet-100 text-violet-800'
    : t === 'expense' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
  return <span className={`badge capitalize ${c}`}>{t.replace('_', ' ')}</span>
}
export function Pager({ page, total, size, params }: { page: number; total: number; size: number; params: Record<string, string | undefined> }) {
  const from = total ? (page - 1) * size + 1 : 0, to = Math.min(page * size, total)
  return (
    <div className="flex items-center justify-between border-t bg-slate-50 px-4 py-3 text-sm text-slate-500">
      <span>Showing {from}-{to} of {total}</span>
      <div className="flex gap-2">
        {page > 1 && <Link className="btn-outline" href={qs({ ...params, page: String(page - 1) })}>Previous</Link>}
        {page * size < total && <Link className="btn-outline" href={qs({ ...params, page: String(page + 1) })}>Next</Link>}
      </div>
    </div>
  )
}
export const Th = ({ children, right }: { children: React.ReactNode; right?: boolean }) => <th className={`px-4 py-3 font-medium ${right ? 'text-right' : ''}`}>{children}</th>
export const Empty = ({ cols, text = 'Nothing found' }: { cols: number; text?: string }) => <tr><td colSpan={cols} className="px-4 py-10 text-center text-slate-400">{text}</td></tr>
