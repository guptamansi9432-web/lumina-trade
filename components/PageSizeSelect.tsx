'use client'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { PAGE, PAGE_SIZES } from '@/lib/utils'

export default function PageSizeSelect({
  size,
  params,
  unit,
}: {
  unit?: 'dates'
  size: number
  params: Record<string, string | undefined>
}) {
  const pathname = usePathname()
  const [selected, setSelected] = useState(size)
  const [navigating, setNavigating] = useState(false)

  useEffect(() => {
    setSelected(size)
    setNavigating(false)
  }, [size])

  return (
    <label className="inline-flex items-center gap-1.5 text-xs sm:text-sm">
      <span>Show</span>
      <select
        aria-label={unit ? 'Dates per page' : 'Rows per page'}
        value={selected}
        disabled={navigating}
        onChange={(e) => {
          const next = Number(e.target.value)
          setSelected(next)
          setNavigating(true)
          const sp = new URLSearchParams(window.location.search)
          Object.entries(params).forEach(([k, v]) => {
            if (v && !sp.has(k)) sp.set(k, v)
          })
          sp.delete('page')
          if (next === PAGE) sp.delete('size')
          else sp.set('size', String(next))
          const q = sp.toString()
          window.location.assign(q ? `${pathname}?${q}` : pathname)
        }}
        className="input h-8 w-auto py-1 pl-2 pr-7 text-xs sm:text-sm disabled:opacity-60"
      >
        {PAGE_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <span>{unit && 'dates '}per page</span>
    </label>
  )
}
