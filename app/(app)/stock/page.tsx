import Link from 'next/link'
import { Pencil, Plus, Eye } from 'lucide-react'
import CategoryManager from '@/components/CategoryManager'
import { createClient, readAll, requireResults } from '@/lib/supabase/server'
import { money, num, clean, PAGE, pageSize, qs } from '@/lib/utils'
import { Pager } from '@/components/ui'

const badge = {
  in: ['In Stock', 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'],
  low: ['Low Stock', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
  out: ['Out of Stock', 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'],
} as const

export default async function Stock({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; status?: string; page?: string; size?: string }> }) {
  const { q, category, status, page, size: rawSize } = await searchParams
  const pg = Math.max(Number(page ?? 1), 1)
  const size = pageSize(rawSize)
  const supabase = await createClient()
  let query = supabase.from('products').select('*, categories(name)', { count: 'exact' }).is('deleted_at', null).order('name')
  if (q) {
    const term = clean(q)
    query = query.or(`name.ilike.%${term}%,barcode.ilike.%${term}%,sku.ilike.%${term}%`)
  }
  if (category) query = query.eq('category_id', category)
  if (status) query = status === 'attention' ? query.in('stock_status', ['low','out']) : query.eq('stock_status', status)
  const [{ data: products, count }, { data: cats }, { data: otherRows }] = await Promise.all([
    query.range((pg - 1) * size, pg * size - 1),
    supabase.from('categories').select('id, name, products(count)').order('name'),
    readAll(supabase.from('other_stock').select('product_id, remaining_qty', { count: 'exact' }).eq('status', 'active').gt('remaining_qty', 0).order('id')),
  ]).then(requireResults)
  const otherQtyByProd: Record<string, number> = {}
  ;(otherRows ?? []).forEach((r) => {
    otherQtyByProd[r.product_id] = (otherQtyByProd[r.product_id] ?? 0) + Number(r.remaining_qty ?? 0)
  })
  const categoryList = (cats ?? []).map((c: any) => ({
    id: c.id as string,
    name: c.name as string,
    productCount: Number(c.products?.[0]?.count ?? 0),
  }))
  const listQs = qs({
    q,
    category,
    status,
    page: pg > 1 ? String(pg) : undefined,
    size: size !== PAGE ? String(size) : undefined,
  })
  const returnTo = listQs === '?' ? '/stock' : `/stock${listQs}`
  const withReturn = (href: string) => (returnTo === '/stock' ? href : `${href}${qs({ returnTo })}`)
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Stock Management</h1>
        <div className="flex flex-wrap gap-2"><Link href="/stock/import" className="btn-outline">Import Excel</Link><Link href="/stock/new" className="btn w-full sm:w-auto"><Plus size={16} />Add Product</Link></div>
      </div>
      <CategoryManager categories={categoryList} />
      <form className="card flex flex-wrap items-center gap-3 p-4">
        <input name="q" defaultValue={q} placeholder="Name, SKU or barcode…" className="input w-full sm:max-w-sm" />
        <select name="category" defaultValue={category} className="input w-full sm:w-auto"><option value="">All Categories</option>
          {categoryList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="status" defaultValue={status} className="input w-full sm:w-auto"><option value="">All Stock Status</option>
          <option value="attention">Needs restocking</option><option value="in">In Stock</option><option value="low">Low Stock</option><option value="out">Out of Stock</option></select>
        {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
        <button className="btn-outline w-full sm:w-auto">Filter</button>
      </form>
      <div className="card overflow-hidden">
        <div className="divide-y md:hidden">
          {products?.map((p) => {
            const [label, cls] = badge[p.stock_status as keyof typeof badge]
            return (
              <div key={p.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={withReturn(`/stock/${p.id}`)} prefetch={false} className="font-semibold hover:text-brand">{p.image_url && <img loading="lazy" className="mr-2 inline-block h-10 w-10 rounded border bg-white object-contain" src={p.image_url} alt="" />}{p.name}</Link>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{p.sku}</span> · {p.categories?.name ?? 'Uncategorized'}
                    </div>
                  </div>
                  <span className={`badge shrink-0 ${cls}`}>{label}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                  <div><div className="text-slate-500 dark:text-slate-400">Buy</div><div className="font-semibold">{money(p.purchase_price)}</div></div>
                  <div><div className="text-slate-500 dark:text-slate-400">Sell</div><div className="font-semibold">{money(p.selling_price)}</div></div>
                  <div><div className="text-slate-500 dark:text-slate-400">Stock</div><div className="font-semibold">{num(p.current_stock)} {p.unit}{otherQtyByProd[p.id] ? <span className="ml-1 text-[11px] font-normal text-amber-700 dark:text-amber-300">({num(otherQtyByProd[p.id])} Other)</span> : null}</div></div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Link href={withReturn(`/stock/${p.id}`)} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Eye size={14} />View</Link>
                  <Link href={withReturn(`/stock/${p.id}/edit`)} prefetch={false} className="btn-outline px-2.5 py-1.5 text-xs"><Pencil size={14} />Edit</Link>
                </div>
              </div>
            )
          })}
          {!products?.length && <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">No products found</div>}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"><tr>
            {['Product Name', 'SKU / Code', 'Category', 'Purchase', 'Selling', 'Available', 'Status', 'Actions'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{products?.map((p) => { const [label, cls] = badge[p.stock_status as keyof typeof badge]; return (
              <tr key={p.id} className="border-t"><td className="px-4 py-3 font-medium"><Link href={withReturn(`/stock/${p.id}`)} prefetch={false}>{p.image_url && <img loading="lazy" className="mr-2 inline-block h-10 w-10 rounded border bg-white object-contain" src={p.image_url} alt="" />}{p.name}</Link></td>
                <td className="px-4 py-3 font-mono text-xs">{p.sku}</td><td className="px-4 py-3">{p.categories?.name ?? '—'}</td>
                <td className="px-4 py-3">{money(p.purchase_price)}</td><td className="px-4 py-3">{money(p.selling_price)}</td>
                <td className="px-4 py-3">{num(p.current_stock)} {p.unit}{otherQtyByProd[p.id] ? <span className="ml-1.5 badge bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">{num(otherQtyByProd[p.id])} Other</span> : null}</td>
                <td className="px-4 py-3"><span className={`badge ${cls}`}>{label}</span></td>
                <td className="flex gap-3 px-4 py-3"><Link href={withReturn(`/stock/${p.id}`)} prefetch={false} aria-label="View"><Eye size={16} /></Link><Link href={withReturn(`/stock/${p.id}/edit`)} prefetch={false} aria-label="Edit"><Pencil size={16} /></Link></td></tr>) })}
              {!products?.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">No products found</td></tr>}
            </tbody></table>
        </div>
        <Pager
          page={pg}
          total={count ?? 0}
          size={size}
          params={{ q, category, status, size: size !== PAGE ? String(size) : undefined }}
        />
      </div>
    </div>
  )
}
