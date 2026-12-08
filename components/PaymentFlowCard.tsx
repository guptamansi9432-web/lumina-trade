'use client'
import { useState } from 'react'
import { Smartphone, Banknote, Wallet } from 'lucide-react'
import { money } from '@/lib/utils'

type FlowPeriod = 'today' | 'yesterday' | 'weekly' | 'monthly'
type FlowBucket = { upi: number; cash: number }

export default function PaymentFlowCard({
  data,
  todayLabel,
  yesterdayLabel,
}: {
  data: Record<FlowPeriod, FlowBucket>
  todayLabel: string
  yesterdayLabel: string
}) {
  const [period, setPeriod] = useState<FlowPeriod>('today')
  const options: { key: FlowPeriod; label: string; hint: string }[] = [
    { key: 'today', label: 'Today', hint: `Today (${todayLabel})` },
    { key: 'yesterday', label: 'Yesterday', hint: `Yesterday (${yesterdayLabel})` },
    { key: 'weekly', label: 'Weekly', hint: 'This week (Mon–Today)' },
    { key: 'monthly', label: 'Monthly', hint: 'This month' },
  ]
  const cur = data[period]
  const total = cur.upi + cur.cash
  const upiPct = total > 0 ? Math.round((cur.upi / total) * 100) : 0
  const cashPct = total > 0 ? 100 - upiPct : 0
  const activeHint = options.find((o) => o.key === period)?.hint ?? ''

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">UPI &amp; Cash Flow</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Sales collections · {activeHint}</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg border p-1 text-xs sm:text-sm" role="tablist" aria-label="Payment flow period">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="tab"
              aria-selected={period === o.key}
              onClick={() => setPeriod(o.key)}
              className={`rounded px-2.5 py-1 sm:px-3 transition-colors ${
                period === o.key ? 'bg-[#4c0bb0] text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border bg-slate-50/70 p-4 dark:bg-slate-800/40">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">UPI</div>
            <div className="mt-1 text-xl font-bold sm:text-2xl">{money(cur.upi)}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{upiPct}% of flow</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-100 text-brand dark:bg-violet-950/60 dark:text-violet-300">
            <Smartphone size={20} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border bg-slate-50/70 p-4 dark:bg-slate-800/40">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cash</div>
            <div className="mt-1 text-xl font-bold sm:text-2xl">{money(cur.cash)}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{cashPct}% of flow</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Banknote size={20} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border bg-brand/5 p-4 dark:bg-violet-950/25">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total (UPI + Cash)</div>
            <div className="mt-1 text-xl font-bold text-brand sm:text-2xl dark:text-violet-300">{money(total)}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{activeHint}</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#4c0bb0] text-white">
            <Wallet size={20} />
          </div>
        </div>
      </div>
    </div>
  )
}
