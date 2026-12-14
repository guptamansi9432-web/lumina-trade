'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell } from 'lucide-react'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function StockAlerts() {
  const path = usePathname()
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let mounted = true
    const refresh = async () => {
      if (document.hidden) return
      const result = await createClient().from('products').select('id', { count: 'exact', head: true })
        .is('deleted_at', null).in('stock_status', ['low', 'out'])
      if (mounted) setCount(result.count)
    }
    void refresh()
    const timer = setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { mounted = false; clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [path])
  return <Link href="/stock?status=attention" className="relative inline-flex p-2" title="Low and out-of-stock products"
    aria-label={count == null ? 'Check stock alerts' : count + ' stock alerts'}>
    <Bell size={19} />
    {!!count && <span aria-live="polite" className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{count}</span>}
  </Link>
}
