'use client'
import { useEffect, useRef, useState } from 'react'
import { dictationSession, type SpeechResults } from '@/lib/dictation'
import { Mic, Square } from 'lucide-react'

type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: (event: { results: SpeechResults }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
  start(): void
  stop(): void
  abort(): void
}
type Engine = new () => Recognition

export default function VoiceOrder({ append, listening, setListening }: {
  append: (line: string) => void
  listening: boolean
  setListening: (value: boolean) => void
}) {
  const active = useRef<Recognition | null>(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  useEffect(
    () => () => {
      const current = active.current
      active.current = null
      current?.abort()
    },
    [],
  )
  function toggle() {
    if (active.current) {
      active.current.stop()
      return
    }
    const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine }
    const Speech = browser.SpeechRecognition || browser.webkitSpeechRecognition
    if (!Speech) return setError('Voice recognition is unavailable here. Use keyboard dictation or type below.')
    setError('')
    try {
      const mic = (active.current = new Speech())
      const session = dictationSession(append)
      mic.lang = 'en-IN'
      mic.continuous = false
      mic.interimResults = true
      mic.onresult = (e) => {
        if (active.current === mic) setPreview(session.update(e.results))
      }
      mic.onerror = (e) => {
        if (active.current !== mic) return
        active.current = null
        setPreview('')
        setListening(false)
        setError(
          e.error === 'not-allowed'
            ? 'Allow microphone access to dictate.'
            : 'Could not hear the order. Retry or type below.',
        )
      }
      mic.onend = () => {
        if (active.current !== mic) return
        active.current = null
        session.finish()
        setPreview('')
        setListening(false)
      }
      mic.start()
      setListening(true)
    } catch {
      active.current = null
      setError('Could not start the microphone. Type below.')
    }
  }
  return (
    <>
      <p>Speak in English. Your browser may send audio to its speech service.</p>
      <button type="button" className="btn" onClick={toggle}>
        {listening ? (
          <>
            <Square size={16} /> Stop listening
          </>
        ) : (
          <>
            <Mic size={16} /> Dictate items
          </>
        )}
      </button>
      {listening && <p role="status">{preview || 'Listening…'}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
