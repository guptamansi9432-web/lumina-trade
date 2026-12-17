'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, ScanLine } from 'lucide-react'
import { parseReceipt, type Receipt } from '@/lib/receipt'
import { createClient } from '@/lib/supabase/client'
import { money } from '@/lib/utils'
import type { SelectableProduct } from './ProductSelect'

export type BillDraft = Receipt & { supplierId: string; products: (SelectableProduct | undefined)[] }

async function matchBill(bill: Receipt, signal: AbortSignal): Promise<BillDraft> {
  const db = createClient()
  const { data } = bill.supplier ? await db.rpc('party_search', {
    p_kind: 'purchase', p_query: bill.supplier,
  }).abortSignal(signal) : { data: [] }
  const suppliers = data?.filter((p: { name: string }) => p.name.toLowerCase() === bill.supplier.toLowerCase())
  const products: BillDraft['products'] = []
  for (let i = 0; i < bill.items.length; i += 4) {
    signal.throwIfAborted()
    const batch = await Promise.all(bill.items.slice(i, i + 4).map(async item => {
      const term = (item.code || item.name).toLowerCase()
      const { data } = await db.rpc('catalog_search', { p_query: term, p_exact: !!item.code })
        .select('id,name,sku,barcode,unit,purchase_price,selling_price,current_stock').abortSignal(signal)
      const matches = Array.isArray(data) && data.filter(p => [p.sku, p.barcode, item.code ? null : p.name]
        .some(value => value?.toLowerCase() === term))
      return matches && matches.length === 1 ? matches[0] : undefined
    }))
    products.push(...batch)
  }
  return { ...bill, supplierId: suppliers?.length === 1 ? suppliers[0].id : '', products }
}

async function readPhoto(url: string, signal: AbortSignal, progress: (message: string) => void) {
  const image = new Image()
  image.src = url
  await image.decode()
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  const scale = Math.min(2, 1800 / image.naturalWidth, 4400 / image.naturalHeight)
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.filter = 'grayscale(1) contrast(125%)'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr',
    workerBlobURL: false,
    logger: m => {
      if (m.status === 'recognizing text') progress('Reading bill… ' + Math.round(m.progress * 100) + '%')
    },
  })
  const stop = () => { void worker.terminate() }
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', stop, { once: true })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    return (await worker.recognize(canvas)).data.text.trim()
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate()
  }
}

export default function BillUpload({ onApply, disabled }: { onApply: (draft: BillDraft) => void; disabled: boolean }) {
  const [photo, setPhoto] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const camera = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef({ onApply, disabled })
  useEffect(() => { latest.current = { onApply, disabled } }, [onApply, disabled])
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => { active.current?.abort() }, [])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo) }, [photo])
  const bill = useMemo(() => parseReceipt(text), [text])

  function choosePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void scan(file)
  }

  async function scan(file: File) {
    setError('')
    if (file.size > 15 * 1024 * 1024 || !file.type.startsWith('image/')) {
      setError('Choose a bill photo up to 15 MB.')
      return
    }
    const url = URL.createObjectURL(file)
    setPhoto(url)
    setText('')
    setBusy('Preparing scanner…')
    const controller = active.current = new AbortController()
    try {
      const raw = await readPhoto(url, controller.signal, setBusy)
      setText(raw)
    } catch {
      setError('Could not read the photo. Try a clear JPG or PNG, or enter the purchase manually.')
    } finally { setBusy('') }
  }

  async function apply() {
    setError('')
    setBusy('Matching products…')
    const controller = active.current = new AbortController()
    try {
      const draft = await matchBill(bill, controller.signal)
      if (!controller.signal.aborted && !latest.current.disabled) latest.current.onApply(draft)
    } catch {
      setError('Could not match this bill. Try again or enter the purchase manually.')
    } finally { setBusy('') }
  }

  return <section id="bill-upload" className="card scroll-mt-20 space-y-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-semibold">Scan a purchase bill</h2>
        <p className="text-sm text-slate-500">Use a straight, well-lit photo of a printed English bill. The photo stays on this device.</p></div>
      <input hidden type="file" accept="image/*" capture="environment" ref={camera} onChange={choosePhoto} />
      <input hidden type="file" accept="image/*" ref={input} onChange={choosePhoto} />
      <div className="grid w-full grid-cols-2 gap-2 md:block md:w-auto">
        <button type="button" className="btn px-2 md:hidden" disabled={disabled || !!busy} onClick={() => camera.current?.click()}>
          <Camera size={17} />{photo ? 'Retake' : 'Take photo'}
        </button>
        <button type="button" className="btn-outline max-md:px-2" disabled={disabled || !!busy} onClick={() => input.current?.click()}>
          <ScanLine size={17} /><span className="md:hidden">Gallery</span>
          <span className="hidden md:inline">{photo ? 'Choose another photo' : 'Upload bill photo'}</span>
        </button>
      </div>
    </div>
    {busy && <p role="status" className="text-sm">{busy}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {photo && <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
      <a href={photo} target="_blank" rel="noopener noreferrer" className="text-sm text-brand">
        <img alt="Bill preview" src={photo} className="mb-1 max-h-36 rounded" />View full photo
      </a>
      {!busy && <div className="min-w-0 space-y-3 text-sm">
        <p>{[bill.supplier, bill.date, bill.items.length + ' items', bill.total == null ? 'Total unreadable' : money(bill.total)].filter(Boolean).join(' · ')}</p>
        <details><summary className="cursor-pointer text-brand">Review or correct scanned text</summary>
          <textarea aria-label="Scanned bill text" className="input mt-2 h-48 font-mono text-xs" rows={9} value={text} onChange={e => setText(e.target.value)} />
        </details>
        {bill.items.length ? <button type="button" className="btn max-md:w-full" disabled={disabled} onClick={apply}>Fill purchase for review</button>
          : <p>No items detected. Try a closer photo or correct the text using one item per line, e.g. Rice 2 50 100.</p>}
      </div>}
    </div>}
  </section>
}
