import Link from 'next/link'
import { Trash2, Layers, PackageCheck, IndianRupee } from 'lucide-react'
import { createClient, readAll, requireResults } from '@/lib/supabase/server'
import { clean, fmtDate, money, num, PAGE, pageSize, qs } from '@/lib/utils'
import { Empty, Pager, Th } from '@/components/ui'
import ActionButton from '@/components/ActionButton'
import OtherStockForm from '@/components/OtherStockForm'
import { removeOtherStock } from './actions'

type SP = { q?: string; tab?: string; page?: string; size?: string }

export default async function OtherStockPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const tab = sp.tab === 'sold_out' ? 'sold_out' : 'active'
  const pg = Math.max(Number(sp.page ?? 1), 1)
  const size = pageSize(sp.size)
  const supabase = await createClient()

  let q = supabase
    .from('other_stock')
    .select('*, products(id, name, sku, unit, selling_price)', { count: 'exact' })
    .eq('status', tab)
    .order(tab === 'sold_out' ? 'sold_out_at' : 'created_at', { ascending: false })

  if (sp.q) {
    const s = clean(sp.q)
    const { data: matchedProds } = await supabase
      .from('products')
      .select('id')
      .or(`name.ilike.%${s}%,sku.ilike.%${s}%`).throwOnError()
    const ids = (matchedProds ?? []).map((p) => p.id)
    q = q.or(`owner_name.ilike.%${s}%${ids.length ? `,product_id.in.(${ids.join(',')})` : ''}`)
  }

  const [{ data: rows, count }, { data: products }, { data: summaryRows }] = await Promise.all([
    q.range((pg - 1) * size, pg * size - 1),
    supabase
      .from('products')
      .select('id, name, sku, unit, selling_price, purchase_price, current_stock')
      .is('deleted_at', null)
      .gt('current_stock', 0)
      .order('name'),
    readAll(supabase.from('other_stock')
      .select('product_id, owner_name, remaining_qty, sold_qty, sold_amount, status', { count: 'exact' })
      .in('status', ['active', 'sold_out']).order('id')),
  ]).then(requireResults)

  const all = summaryRows ?? []
  const allocatedByProduct: Record<string, number> = {}
  const ownerMap: Record<string, { remaining: number; sold: number; owed: number }> = {}
  let activeUnits = 0
  let totalSoldQty = 0
  let totalOwed = 0

  for (const r of all) {
    const rem = Number(r.remaining_qty ?? 0)
    const sold = Number(r.sold_qty ?? 0)
    const owed = Number(r.sold_amount ?? 0)
    if (r.status === 'active') {
      activeUnits += rem
      allocatedByProduct[r.product_id] = (allocatedByProduct[r.product_id] ?? 0) + rem
    }
    totalSoldQty += sold
    totalOwed += owed
    const cur = ownerMap[r.owner_name] ?? { remaining: 0, sold: 0, owed: 0 }
    if (r.status === 'active') cur.remaining += rem
    cur.sold += sold
    cur.owed += owed
    ownerMap[r.owner_name] = cur
  }

  const owners = Object.entries(ownerMap).sort((a, b) => b[1].owed - a[1].owed || b[1].remaining - a[1].remaining)
  const list: any[] = rows ?? []

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Other Stock</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Track third-party / old stock inside your inventory — auto-deducts on Sales and clears when sold out.
          </p>
        </div>
        <Link href="/stock" className="btn-outline">View All Stock</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="card flex items-center justify-between p-4 sm:p-5">
          <div>
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Active Other Qty</div>
            <div className="mt-1 text-2xl font-bold sm:text-3xl">{num(activeUnits)}</div>
          </div>
          <Layers className="text-brand" />
        </div>
        <div className="card flex items-center justify-between p-4 sm:p-5">
          <div>
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Sold Qty</div>
            <div className="mt-1 text-2xl font-bold sm:text-3xl">{num(totalSoldQty)}</div>
          </div>
          <PackageCheck className="text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="card flex items-center justify-between p-4 sm:p-5">
          <div>
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Amount Owed to Owners</div>
            <div className="mt-1 text-2xl font-bold text-brand sm:text-3xl dark:text-violet-300">{money(totalOwed)}</div>
          </div>
          <IndianRupee className="text-brand" />
        </div>
      </div>

      {owners.length > 0 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Owner Summary</div>
          <div className="flex flex-wrap gap-2">
            {owners.map(([owner, v]) => (
              <div key={owner} className="rounded-lg border bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800/60">
                <span className="font-semibold">{owner}</span>
                {' · '}
                <span>{num(v.remaining)} left</span>
                {' · '}
                <span>{num(v.sold)} sold</span>
                {' · '}
                <span className="font-semibold text-brand dark:text-violet-300">Owed {money(v.owed)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <OtherStockForm products={(products ?? []) as any} allocatedByProduct={allocatedByProduct} />

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex gap-1 rounded-lg border p-1 text-xs sm:text-sm">
          <Link
            href={qs({ q: sp.q, size: size !== PAGE ? String(size) : undefined })}
            className={`rounded px-3 py-1 ${tab === 'active' ? 'bg-[#4c0bb0] text-white' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Active
          </Link>
          <Link
            href={qs({ tab: 'sold_out', q: sp.q, size: size !== PAGE ? String(size) : undefined })}
            className={`rounded px-3 py-1 ${tab === 'sold_out' ? 'bg-[#4c0bb0] text-white' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Sold Out
          </Link>
        </div>

        <form className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {tab !== 'active' && <input type="hidden" name="tab" value={tab} />}
          {size !== PAGE && <input type="hidden" name="size" value={String(size)} />}
          <input name="q" defaultValue={sp.q} placeholder="Search product, SKU, or owner…" className="input w-full sm:max-w-xs" />
          <button className="btn-outline w-full sm:w-auto">Search</button>
        </form>
      </div>

      <div className="card overflow-hidden">
        <div className="divide-y md:hidden">
          {list.map((r) => (
            <div key={r.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`/stock/${r.product_id}`} prefetch={false} className="font-semibold hover:text-brand">
                    {r.products?.name ?? '—'}
                  </Link>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Owner: <b className="text-slate-700 dark:text-slate-200">{r.owner_name}</b> · <span className="font-mono">{r.products?.sku}</span>
                  </div>
                </div>
                <span className={`badge ${r.status === 'active' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'}`}>
                  {r.status === 'active' ? 'Active' : 'Sold Out'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                <div><div className="text-slate-500 dark:text-slate-400">Left / Init</div><div className="font-semibold">{num(r.remaining_qty)} / {num(r.initial_qty)} {r.products?.unit}</div></div>
                <div><div className="text-slate-500 dark:text-slate-400">Sold</div><div className="font-semibold">{num(r.sold_qty)} {r.products?.unit}</div></div>
                <div><div className="text-slate-500 dark:text-slate-400">Owed</div><div className="font-semibold text-brand dark:text-violet-300">{money(r.sold_amount)}</div></div>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{fmtDate(r.sold_out_at ?? r.created_at)}</span>
                <ActionButton
                  action={removeOtherStock}
                  fields={{ id: r.id }}
                  confirm="Remove this entry from Other Stock?"
                  label="Remove"
                  className="btn-outline px-2.5 py-1 text-xs text-red-700 dark:text-red-400"
                >
                  <Trash2 size={14} />Remove
                </ActionButton>
              </div>
            </div>
          ))}
          {!list.length && (
            <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">
              {tab === 'active' ? 'No active third-party stock items' : 'No sold-out items yet'}
            </div>
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <Th>Product</Th>
                <Th>Owner</Th>
                <Th right>Initial Qty</Th>
                <Th right>Remaining</Th>
                <Th right>Sold Qty</Th>
                <Th right>Rate / Unit</Th>
                <Th right>Amount Owed</Th>
                <Th>{tab === 'sold_out' ? 'Sold Out Date' : 'Added Date'}</Th>
                <Th>Action</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-3">
                    <Link href={`/stock/${r.product_id}`} prefetch={false} className="font-medium hover:text-brand">
                      {r.products?.name ?? '—'}
                    </Link>
                    <div className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.products?.sku}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {r.owner_name}
                    {r.notes && <div className="text-xs font-normal text-slate-500 dark:text-slate-400">{r.notes}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">{num(r.initial_qty)} {r.products?.unit}</td>
                  <td className="px-4 py-3 text-right font-semibold">{num(r.remaining_qty)} {r.products?.unit}</td>
                  <td className="px-4 py-3 text-right">{num(r.sold_qty)} {r.products?.unit}</td>
                  <td className="px-4 py-3 text-right">{money(r.unit_rate)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-brand dark:text-violet-300">{money(r.sold_amount)}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{fmtDate(r.sold_out_at ?? r.created_at)}</td>
                  <td className="px-4 py-3">
                    <ActionButton
                      action={removeOtherStock}
                      fields={{ id: r.id }}
                      confirm="Remove this entry from Other Stock?"
                      label="Remove"
                    >
                      <Trash2 size={16} />
                    </ActionButton>
                  </td>
                </tr>
              ))}
              {!list.length && <Empty cols={9} text={tab === 'active' ? 'No active third-party stock items' : 'No sold-out items yet'} />}
            </tbody>
          </table>
        </div>

        <Pager
          page={pg}
          total={count ?? 0}
          size={size}
          params={{
            q: sp.q,
            tab: tab !== 'active' ? tab : undefined,
            size: size !== PAGE ? String(size) : undefined,
          }}
        />
      </div>
    </div>
  )
}
