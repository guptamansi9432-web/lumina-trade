import Link from 'next/link'
import { Pencil, Trash2, Plus, Eye } from 'lucide-react'
import ActionButton from '@/components/ActionButton'
import CategoryManager from '@/components/CategoryManager'
import { createClient } from '@/lib/supabase/server'
import { money, num } from '@/lib/utils'
import { deleteProduct } from './actions'

const PAGE = 20
const badge = { in: ['In Stock', 'bg-green-100 text-green-800'], low: ['Low Stock', 'bg-amber-100 text-amber-800'], out: ['Out of Stock', 'bg-red-100 text-red-800'] } as const

export default async function Stock({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; status?: string; page?: string }> }) {
  const { q, category, status, page } = await searchParams
  const pg = Math.max(Number(page ?? 1), 1)
  const supabase = await createClient()
  let query = supabase.from('products').select('*, categories(name)', { count: 'exact' }).is('deleted_at', null).order('name')
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,]/g, '')}%,sku.ilike.%${q.replace(/[%,]/g, '')}%`)
  if (category) query = query.eq('category_id', category)
  if (status) query = query.eq('stock_status', status)
  const [{ data: products, count }, { data: cats }] = await Promise.all([
    query.range((pg - 1) * PAGE, pg * PAGE - 1),
    supabase.from('categories').select('id,name').order('name'),
  ])
  const link = (n: number) => `?${new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...(status && { status }), page: String(n) })}`
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Stock Management</h1>
      <CategoryManager categories={cats ?? []} />
      <form className="card flex flex-wrap items-center gap-3 p-4">
        <input name="q" defaultValue={q} placeholder="Search product name or SKU…" className="input max-w-sm" />
        <select name="category" defaultValue={category} className="input w-auto"><option value="">All Categories</option>
          {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="status" defaultValue={status} className="input w-auto"><option value="">All Stock Status</option>
          <option value="in">In Stock</option><option value="low">Low Stock</option><option value="out">Out of Stock</option></select>
        <button className="btn-outline">Filter</button>
        <Link href="/stock/new" className="btn ml-auto"><Plus size={16} />Add Product</Link>
      </form>
      <div className="card overflow-hidden">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500"><tr>
          {['Product Name', 'SKU / Code', 'Category', 'Purchase', 'Selling', 'Available', 'Status', 'Actions'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{products?.map((p) => { const [label, cls] = badge[p.stock_status as keyof typeof badge]; return (
            <tr key={p.id} className="border-t"><td className="px-4 py-3 font-medium"><Link href={`/stock/${p.id}`}>{p.name}</Link></td>
              <td className="px-4 py-3 font-mono text-xs">{p.sku}</td><td className="px-4 py-3">{p.categories?.name ?? '—'}</td>
              <td className="px-4 py-3">{money(p.purchase_price)}</td><td className="px-4 py-3">{money(p.selling_price)}</td>
              <td className="px-4 py-3">{num(p.current_stock)} {p.unit}</td>
              <td className="px-4 py-3"><span className={`badge ${cls}`}>{label}</span></td>
              <td className="flex gap-3 px-4 py-3"><Link href={`/stock/${p.id}`} aria-label="View"><Eye size={16} /></Link><Link href={`/stock/${p.id}/edit`} aria-label="Edit"><Pencil size={16} /></Link>
                <ActionButton action={deleteProduct} fields={{ id: p.id }} confirm={`Delete ${p.name}? History is kept.`} label="Delete"><Trash2 size={16} /></ActionButton></td></tr>) })}
            {!products?.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400">No products found</td></tr>}
          </tbody></table>
        <div className="flex items-center justify-between border-t bg-slate-50 px-4 py-3 text-sm text-slate-500">
          <span>{count ?? 0} products</span>
          <div className="flex gap-2">{pg > 1 && <Link className="btn-outline" href={link(pg - 1)}>Previous</Link>}
            {pg * PAGE < (count ?? 0) && <Link className="btn-outline" href={link(pg + 1)}>Next</Link>}</div>
        </div>
      </div>
    </div>
  )
}
