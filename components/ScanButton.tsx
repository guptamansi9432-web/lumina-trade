'use client'
import { useEffect, useRef, useState } from 'react'
import { ScanLine } from 'lucide-react'

type Detector = new () => { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }

export default function ScanButton({ onRead }: { onRead: (code: string) => void }) {
  const [active, setActive] = useState(false)
  const [message, setMessage] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const callback = useRef(onRead)
  callback.current = onRead
  useEffect(() => {
    if (!active) return
    let closed = false
    let stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach(track => track.stop())
    async function scan() {
      try {
        const Barcode = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector
        if (!Barcode) throw new Error()
        const detector = new Barcode()
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (closed || !video.current) return stop()
        video.current.srcObject = stream
        await video.current.play()
        while (!closed && video.current) {
          const [code] = await detector.detect(video.current)
          if (closed) return
          if (code?.rawValue) {
            stop()
            setActive(false)
            callback.current(code.rawValue)
            return
          }
          await new Promise(resolve => setTimeout(resolve, 180))
        }
      } catch {
        stop()
        if (!closed) {
          setMessage('Camera scanning unavailable. Type the code or use a USB scanner.')
          setActive(false)
        }
      }
    }
    void scan()
    return () => { closed = true; stop() }
  }, [active])
  return <div className="space-y-2">
    <button type="button" className="btn-outline" onClick={() => { setMessage(''); setActive(!active) }}>
      <ScanLine size={16} />{active ? 'Stop camera' : 'Scan barcode'}
    </button>
    {active && <video muted playsInline ref={video} className="max-h-64 w-full rounded-lg bg-black" />}
    {message && <p className="text-sm" role="status">{message}</p>}
  </div>
}
