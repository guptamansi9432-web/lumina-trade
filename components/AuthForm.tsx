'use client'
import { useActionState } from 'react'
import Link from 'next/link'
import type { FormState } from '@/app/(auth)/actions'
import ThemeToggle from '@/components/ThemeToggle'

type Field = { name: string; label: string; type?: string }
export default function AuthForm(props: {
  title: string; subtitle?: string; action: (s: FormState, f: FormData) => Promise<FormState>
  fields: Field[]; submit: string; links?: { href: string; label: string }[]
}) {
  const [state, formAction, pending] = useActionState(props.action, undefined)
  return (
    <div className="relative flex min-h-screen items-center justify-center p-4">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <form action={formAction} className="card w-full max-w-sm space-y-4 p-6">
        <div><h1 className="text-xl font-bold">{props.title}</h1>
          {props.subtitle && <p className="text-sm text-slate-500 dark:text-slate-400">{props.subtitle}</p>}</div>
        {props.fields.map((f) => (
          <div key={f.name}><label className="label">{f.label}</label>
            <input name={f.name} type={f.type ?? 'text'} required className="input" /></div>
        ))}
        {state?.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
        {state?.message && <p className="text-sm text-green-700 dark:text-green-400">{state.message}</p>}
        <button className="btn w-full" disabled={pending}>{pending ? 'Please wait…' : props.submit}</button>
        <div className="flex justify-between text-sm text-brand">
          {props.links?.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
        </div>
      </form>
    </div>
  )
}
