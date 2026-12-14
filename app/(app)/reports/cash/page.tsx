import Link from 'next/link'
import { createClient, requireResults } from '@/lib/supabase/server'
import { todayStr, TZ, validPeriod } from '@/lib/utils'
import CashForm from './CashForm'

export default async function Cash({ searchParams }: { searchParams: Promise<{day?: string}> }) {
  const day = (await searchParams).day || todayStr()
  if (!validPeriod(day,day)) return <Link href="/reports/cash">Reset date</Link>
  const db = await createClient()
  const [{data:flow},{data:count}] = await Promise.all([
    db.rpc('cash_flow',{p_day:day,p_tz:TZ}), db.from('cash_counts').select('*').eq('day',day).maybeSingle(),
  ]).then(requireResults)
  return <div className="max-w-3xl space-y-5">
    <Link className="text-sm text-brand" href="/reports">← Reports</Link>
    <h1 className="text-2xl font-bold">Cash reconciliation</h1>
    <form className="flex gap-3"><input className="input max-w-xs" type="date" name="day" defaultValue={day} aria-label="Trading date" required /><button className="btn-outline">View</button></form>
    <CashForm key={day} day={day} flow={flow} count={count} />
  </div>
}
