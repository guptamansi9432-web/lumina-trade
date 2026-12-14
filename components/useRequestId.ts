'use client'
import { useEffect, useState } from 'react'

// Keep the same key across retries. A confirmed deposit/payment starts a new request.
export function useRequestId(result?: { message?: string }) {
  const [id, setId] = useState('')
  useEffect(() => { setId(crypto.randomUUID()) }, [])
  useEffect(() => {
    if (result?.message) setId(crypto.randomUUID())
  }, [result])
  return id
}
