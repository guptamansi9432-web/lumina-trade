import { useEffect, useRef, useState } from 'react'

type Line = { product_id: string; qty: string; additions: number }

export function useCartFeedback(cart: Line[]) {
  const previous = useRef(cart)
  const clip = useRef<Promise<ArrayBuffer | null> | null>(null)
  const sound = useRef<{ context: AudioContext; buffer: Promise<AudioBuffer | null> } | null>(null)
  const [notice, setNotice] = useState<{ id: string; qty: string; count: number } | null>(null)

  function loadClip() {
    return clip.current ??= fetch('/cart-added.wav')
      .then(response => response.ok ? response.arrayBuffer() : null)
      .catch(() => null)
  }

  useEffect(() => { void loadClip() }, [])

  // Unlock audio during a tap or keypress, before an asynchronous camera lookup.
  function prepareSound() {
    try {
      if (!sound.current) {
        const context = new AudioContext()
        const buffer = loadClip()
          .then(bytes => bytes && context.decodeAudioData(bytes))
          .catch(() => null)
        sound.current = { context, buffer }
      }
      const { context } = sound.current
      if (context.state !== 'running') void context.resume().catch(() => {})
    } catch {
      // Visual feedback remains available when audio is disabled.
    }
  }

  useEffect(() => () => {
    void sound.current?.context.close().catch(() => {})
    sound.current = null
  }, [])

  useEffect(() => {
    const before = new Map(previous.current.map(line => [line.product_id, line.additions]))
    previous.current = cart
    const added = cart.filter(line => line.additions > (before.get(line.product_id) ?? 0))
    if (!added.length) {
      setNotice(null)
      return
    }
    // A batch from bill or voice entry gets one confirmation.
    const first = added[0]
    setNotice({ id: first.product_id, qty: first.qty, count: added.length })
    const timer = setTimeout(() => setNotice(null), 1300)
    const audio = sound.current
    let current = true
    if (audio) void audio.buffer.then(async buffer => {
      if (current && buffer && audio.context.state === 'suspended') await audio.context.resume()
      if (!current || !buffer || audio.context.state !== 'running') return
      const source = audio.context.createBufferSource()
      source.buffer = buffer
      source.connect(audio.context.destination)
      source.start()
    }).catch(() => {})
    return () => { current = false; clearTimeout(timer) }
  }, [cart])

  return { notice, prepareSound }
}
