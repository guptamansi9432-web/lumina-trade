'use client'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

export default function PageError({ reset }: { reset: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <section role="alert" className="card space-y-3 p-6">
      <h1 className="text-lg font-semibold">Unable to load this page</h1>
      <p>Try again to load the latest data. If you just submitted a transaction, check its history before submitting again.</p>
      <button type="button" className="btn" disabled={pending} onClick={() => start(() => {
        router.refresh()
        reset()
      })}>{pending ? 'Loading…' : 'Try again'}</button>
    </section>
  )
}
