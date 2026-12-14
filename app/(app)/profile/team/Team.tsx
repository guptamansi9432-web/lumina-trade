'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { DatabaseRows } from '@/lib/database.generated'

type Count = DatabaseRows['inventory_counts'] & {products:{name:string;unit:string}|null}
type Item = Pick<DatabaseRows['products'],'id'|'name'|'unit'|'sku'|'current_stock'>
export default function Team({id,owner,members,counts}:{id:string;owner:boolean;members:DatabaseRows['inventory_members'][];counts:Count[]}) {
  const router = useRouter()
  const [busy,start] = useTransition()
  const [message,setMessage] = useState('')
  const [catalog,setCatalog] = useState<{owner:string;items:Item[]}>()
  const db = createClient()
  function run(query:PromiseLike<{error:{message:string}|null}>, success:string) {
    start(async () => {
      const {error} = await query
      setMessage(error?.message ?? success)
      if (!error) router.refresh()
    })
  }
  return <div className="space-y-4">
    {owner && <div className="card space-y-3 p-5">
      <h2 className="font-bold">Grant inventory access</h2>
      <p className="text-sm">Viewers see product names, SKUs and quantities. Counters can also submit stock counts for your approval. Re-enter a member ID to change access.</p>
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={e=>{
        e.preventDefault()
        const values = Object.fromEntries(new FormData(e.currentTarget))
        if (confirm('Grant access to account '+values.member_id+'?')) run(db.from('inventory_members').upsert({...values,owner_id:id},{onConflict:'owner_id,member_id'}),'Access saved.')
      }}>
        <input className="input" name="member_id" placeholder="Member account ID" aria-label="Member account ID" required />
        <input className="input" name="label" placeholder="Member name" aria-label="Member name" required maxLength={80} />
        <select name="access_level" className="input" aria-label="Access level"><option value="viewer">Viewer</option><option value="counter">Stock counter</option></select>
        <button className="btn" disabled={busy}>Save access</button>
      </form>
      {members.filter(m=>m.owner_id===id).map(m=><div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" key={m.member_id}>
        <span>{m.label} · {m.access_level} <small>{m.member_id}</small></span>
        <button className="btn-outline" disabled={busy} onClick={()=>{ if(confirm('Revoke access and discard pending counts?')) run(db.from('inventory_members').delete().eq('owner_id',id).eq('member_id',m.member_id),'Access removed.') }}>Revoke</button>
      </div>)}
    </div>}
    {counts.filter(c=>c.owner_id===id).map(c=><div key={c.id} className="card flex flex-wrap items-center gap-2 p-4">
      <span>{members.find(m=>m.member_id===c.member_id && m.owner_id===id)?.label} · {c.products?.name} · {c.expected} → {c.counted} {c.products?.unit}</span>
      {[true,false].map(apply=><button className="btn-outline" key={String(apply)} disabled={busy || (!c.products && apply)}
        onClick={()=>{ if(!apply || confirm('Apply this count to inventory?')) run(db.rpc('review_count',{p_id:c.id,p_apply:apply}),'Count reviewed.') }}>{apply?'Apply count':'Dismiss'}</button>)}
    </div>)}
    {members.filter(m=>m.member_id===id).map(m=><div className="card space-y-3 p-4" key={m.owner_id}>
      <h2 className="break-all font-semibold">Shared inventory · {m.owner_id}</h2>
      <form className="flex gap-2" onSubmit={e=>{
        e.preventDefault()
        const search = new FormData(e.currentTarget).get('search')
        start(async ()=>{
          const {data,error}=await db.rpc('shared_catalog',{p_owner:m.owner_id,p_search:search})
          setCatalog({owner:m.owner_id,items:data ?? []})
          setMessage(error?.message ?? (data?.length ? 'Showing up to 50 matches.' : 'No matches.'))
        })
      }}><input className="input" name="search" aria-label="Shared product search" placeholder="Name, SKU or barcode"/><button disabled={busy} className="btn">Find</button></form>
      {catalog?.owner===m.owner_id && catalog.items.map(item=><form key={item.id} className="flex flex-wrap items-center gap-2 border-t pt-2" onSubmit={e=>{
        e.preventDefault()
        run(db.from('inventory_counts').insert({owner_id:m.owner_id,product_id:item.id,expected:item.current_stock,counted:Number(new FormData(e.currentTarget).get('qty'))}),'Count sent for approval.')
      }}>
        <span className="grow">{item.name} · {item.sku} · {item.current_stock} {item.unit}</span>
        {m.access_level==='counter' && <><input className="input w-28" aria-label={'Count '+item.name} type="number" min="0" step=".001" required name="qty"/><button className="btn-outline" disabled={busy}>Submit count</button></>}
      </form>)}
    </div>)}
    <p className="text-sm" role="status">{message}</p>
  </div>
}
