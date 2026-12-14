'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayStr } from '@/lib/utils'

export default function BusinessBackup() {
  const [message,setMessage] = useState('')
  const [pending,start] = useTransition()
  const router = useRouter()
  function backup() {
    start(async () => {
      const { data,error } = await createClient().rpc('export_business')
      if (error || !data) return setMessage(error?.message ?? 'Backup failed')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
      const link = document.createElement('a')
      link.href = url
      link.download = 'lumina-' + todayStr() + '.json'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),60000)
      setMessage('Download requested. Store the file securely.')
    })
  }
  function restore(file:File) {
    start(async () => {
      try {
        const data = JSON.parse(await file.text())
        if (data?.format !== 'lumina-1' || !data.tables) throw new Error()
        if (!confirm('Restore the backup from '+data.created+' into this empty business? This replaces the default expense categories and business settings.')) return
        const { error } = await createClient().rpc('restore_business',{p_backup:data})
        if (error) return setMessage(error.message)
        setMessage('Business restored.')
        router.refresh()
      } catch { setMessage('Unable to read or restore this backup.') }
    })
  }
  return <details className="card space-y-3 p-5 text-sm">
    <summary className="cursor-pointer font-semibold">Business backup and restore</summary>
    <p>JSON includes confidential business and customer records. Keep it private. Sign-in credentials, avatars and team access are excluded.</p>
    <button className="btn-outline" disabled={pending} onClick={backup}>Download backup</button>
    <p>Restore only your own trusted file into an empty business with the original owner account ID.</p>
    <input type="file" accept=".json" className="input" aria-label="Restore business backup" disabled={pending} onChange={e=>{
      const file=e.target.files?.[0]
      if(file) restore(file)
      e.target.value=''
    }} />
    <p role="status">{pending ? 'Processing…' : message}</p>
  </details>
}
