'use client'

import { memo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type { Kind } from '@/lib/docs'
import DocumentRows from './DocumentRows'

const DayRows = memo(DocumentRows)

export default function DocumentDays({ kind, days }: { kind: Kind; days: [string, any[]][] }) {
  const [open, setOpen] = useState(() => new Set([days[0]?.[0]]))
  function toggle(date: string) {
    setOpen(previous => {
      const next = new Set(previous)
      if (next.has(date)) next.delete(date)
      else next.add(date)
      return next
    })
  }
  return (
    <div>
      <div className="flex justify-end gap-3 px-4 py-1 text-xs font-medium text-brand">
        <button type="button" className="py-2" onClick={() => setOpen(new Set(days.map(([date]) => date)))}>Expand all</button>
        <button type="button" className="py-2" onClick={() => setOpen(new Set())}>Collapse all</button>
      </div>
      {days.map(([date, records]) => (
        <div key={date} className="border-t">
          <button type="button" aria-expanded={open.has(date)} onClick={() => toggle(date)}
            className="flex w-full items-center gap-3 bg-slate-50 px-4 py-4 text-left hover:bg-violet-50 dark:bg-slate-800/60 dark:hover:bg-slate-800">
            <ChevronRight size={17} className={`shrink-0 text-brand transition-transform ${open.has(date) ? 'rotate-90' : ''}`} />
            <span className="flex-1 text-sm font-semibold">{date}</span>
            <span className="rounded-full border bg-white px-2.5 py-1 text-xs dark:bg-slate-900">
              {records.length} {records.length === 1 ? 'record' : 'records'}
            </span>
          </button>
          {open.has(date) && <DayRows kind={kind} rows={records} />}
        </div>
      ))}
    </div>
  )
}
