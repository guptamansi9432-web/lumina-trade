'use client'
import { useEffect, useRef, useState } from 'react'
import { Check, ScanLine } from 'lucide-react'
import { createScanSession } from '@/lib/scan-session'
import { cameraReader } from '@/lib/barcode-reader'

function cameraError(error: unknown) {
  switch (error instanceof Error ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access blocked. Allow Camera in the browser’s website settings, then try again.'
    case 'NotReadableError':
    case 'AbortError':
      return 'Camera could not start. Close other apps using the camera, then try again.'
    case 'NotFoundError':
      return 'No camera found. Type the barcode in search.'
    default:
      return 'Camera could not start. Open this page directly in Safari or Chrome and try again.'
  }
}

export default function ScanButton({ onRead }: { onRead: (code: string) => void }) {
  const [active, setActive] = useState(false)
  const [message, setMessage] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const callback = useRef(onRead)
  callback.current = onRead
  useEffect(() => {
    const preview = video.current
    if (!active || !preview) return
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage(window.isSecureContext
        ? 'Camera access is unavailable in this browser. Open the page directly in Safari or Chrome.'
        : 'Open this page over HTTPS to use the camera.')
      setActive(false)
      return
    }
    let closed = false
    let stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach(track => track.stop())
    const accept = createScanSession()
    async function scan(element: HTMLVideoElement) {
      let decoding = false
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        })
        if (closed) return stop()
        element.muted = true
        element.playsInline = true
        element.srcObject = stream
        await element.play()
        if (closed) return
        decoding = true
        const read = await cameraReader()
        while (!closed) {
          if (element.readyState >= 2 && element.videoWidth && element.videoHeight && !element.paused) {
            const value = await read(element)
            if (closed) return
            const code = accept(value, performance.now())
            if (code) callback.current(code)
          }
          await new Promise(resolve => setTimeout(resolve, 150))
        }
      } catch (error) {
        stop()
        if (!closed) {
          setMessage(decoding
            ? 'The barcode reader failed to run. Reload this page and try again.'
            : cameraError(error))
          setActive(false)
        }
      }
    }
    void scan(preview)
    return () => { closed = true; stop(); preview.srcObject = null }
  }, [active])
  return <div className={active ? 'w-full space-y-2' : 'space-y-2'}>
    <button type="button" className={active ? 'btn' : 'btn-outline'} onClick={() => { setMessage(''); setActive(!active) }}>
      {active ? <><Check size={16} />Done</> : <><ScanLine size={16} />Scan barcode</>}
    </button>
    {active && <>
      <video autoPlay muted playsInline ref={video} className="max-h-64 w-full rounded-lg bg-black" />
      <p className="text-sm">Show one barcode at a time. To add the same item again, move it out of view for a second, then scan again.</p>
    </>}
    {message && <p className="text-sm" role="status">{message}</p>}
  </div>
}
