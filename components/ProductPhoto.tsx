'use client'
import { useState } from 'react'

export default function ProductPhoto({ initial }: { initial?: string | null }) {
  const [src, setSrc] = useState(initial ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load(file: File) {
    setBusy(true)
    setError('')
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image under 5 MB.')
      const image = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const ratio = Math.min(1, 240 / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * ratio))
      canvas.height = Math.max(1, Math.round(image.height * ratio))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      image.close()
      const url = canvas.toDataURL('image/jpeg', 0.78)
      if (url.length > 80000) throw new Error('Choose a simpler image.')
      setSrc(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read image')
    } finally {
      setBusy(false)
    }
  }
  return <div className="flex flex-wrap items-center gap-3">
    {src && <img alt="Product preview" src={src} className="h-20 w-20 rounded-lg border bg-white object-contain" />}
    <label className="min-w-0 flex-1"><span className="label">Product photo · up to 5 MB</span>
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="input text-xs"
        onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }} />
    </label>
    <input type="hidden" name="image_url" value={busy ? 'loading' : src} />
    {src && <button type="button" disabled={busy} className="btn-outline" onClick={() => setSrc('')}>Remove</button>}
    <span role="status" className="text-xs">{busy ? 'Preparing photo…' : error}</span>
  </div>
}
