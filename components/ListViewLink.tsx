'use client'

import Link, { useLinkStatus } from 'next/link'
import { CalendarDays, LoaderCircle, Table2 } from 'lucide-react'

function ViewLabel({ grouped }: { grouped: boolean }) {
  const { pending } = useLinkStatus()
  const Icon = grouped ? CalendarDays : Table2
  return (
    <>
      {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Icon size={16} />}
      <span role="status">
        {pending && <span className="sr-only">Loading </span>}
        {grouped ? 'By date' : 'Table'}
      </span>
    </>
  )
}

export default function ListViewLink({ href, active, grouped = false }: {
  href: string
  active: boolean
  grouped?: boolean
}) {
  return (
    <Link href={href} scroll={false} aria-current={active ? 'page' : undefined}
      className={active ? 'btn' : 'btn-outline border-transparent'}>
      <ViewLabel grouped={grouped} />
    </Link>
  )
}
