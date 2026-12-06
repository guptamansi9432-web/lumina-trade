'use client'
import { useActionState } from 'react'
type Act = (s: any, f: FormData) => Promise<{ error?: string; message?: string } | void>
export default function ActionButton({ action, fields, confirm, className, label, children }:
  { action: Act; fields: Record<string, string>; confirm?: string; className?: string; label?: string; children: React.ReactNode }) {
  const [state, fa, pending] = useActionState(action, undefined)
  return (
    <form action={fa} className="inline-flex items-center" onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault() }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button disabled={pending} aria-label={label} title={label} className={className}>{children}</button>
      {(state as any)?.error && <span className="ml-2 text-xs text-red-600 dark:text-red-400">{(state as any).error}</span>}
    </form>
  )
}
