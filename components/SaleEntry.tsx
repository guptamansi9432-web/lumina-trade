'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, ImagePlus, MessageCircle, Mic, ReceiptText, X } from 'lucide-react'
import { recognizePhoto } from '@/app/(app)/sales/new/vision'
import { parseReceipt } from '@/lib/receipt'
import { parseOrder, saleQuantity, validQuantity, type RequestLine } from '@/lib/sale-entry'
import { photoMatches } from '@/lib/photo-match'
import { readPhoto } from '@/lib/read-photo'
import { createClient } from '@/lib/supabase/client'
import { money } from '@/lib/utils'
import ProductSelect, { type SelectableProduct } from './ProductSelect'
import VoiceOrder from './VoiceOrder'

const modes = { Voice: Mic, WhatsApp: MessageCircle, 'Scan bill': ReceiptText, 'Find by photo': Camera }
type Mode = keyof typeof modes
type Props = {
  vision: boolean
  disabled: boolean
  cart: { product_id: string; qty: string; price: string }[]
  canEditPrice: boolean
  allowNegativeStock: boolean
  addToCart: (p: SelectableProduct, qty: number, price: number) => void
}
type Row = { line: RequestLine; product?: SelectableProduct; qty: string }

function select(line: RequestLine, product?: SelectableProduct): Row {
  const qty = product ? saleQuantity(line, product.unit) : line.qty
  return { line, product, qty: qty == null ? '' : String(qty) }
}

async function match(line: RequestLine, signal: AbortSignal) {
  const term = (line.code || line.name).trim().toLowerCase()
  const { data, error } = await createClient()
    .rpc('catalog_search', { p_query: term })
    .select('id,name,sku,barcode,unit,selling_price,purchase_price,current_stock')
    .abortSignal(signal)
  if (error || !Array.isArray(data)) throw error
  const matches = data.filter((p: SelectableProduct & { barcode: string | null }) =>
    [p.name, p.sku, p.barcode].some((v) => v?.toLowerCase() === term),
  )
  return select(line, matches.length === 1 ? matches[0] : undefined)
}

export default function SaleEntry(props: Props) {
  const [mode, setMode] = useState<Mode>()
  return (
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {(Object.keys(modes) as Mode[]).map((label) => {
        const Icon = modes[label]
        return (
          <button
            type="button"
            key={label}
            disabled={props.disabled}
            className="btn-outline min-h-11 px-1"
            onClick={() => setMode(label)}
          >
            <Icon size={16} />
            {label}
          </button>
        )
      })}
      {mode &&
        createPortal(<EntryDialog {...props} mode={mode} close={() => setMode(undefined)} />, document.body)}
    </div>
  )
}

function EntryDialog({
  vision,
  mode,
  close,
  cart,
  addToCart,
  canEditPrice,
  allowNegativeStock,
  disabled,
}: Props & { mode: Mode; close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const task = useRef<AbortController | null>(null)
  const [photo, setPhoto] = useState('')
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof photoMatches>>>([])
  const [listening, setListening] = useState(false)
  const [text, setText] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const bill = mode === 'Scan bill'
  const visual = mode === 'Find by photo'
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    return () => {
      task.current?.abort()
      dialog.close()
    }
  }, [])
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo)
    },
    [photo],
  )

  async function run(message: string, work: (signal: AbortSignal) => Promise<void>) {
    const controller = (task.current = new AbortController())
    setBusy(message)
    setError('')
    try {
      await work(controller.signal)
    } catch {
      setError('Could not complete this step. Retry or enter items manually.')
    } finally {
      setBusy('')
    }
  }

  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 15 * 1024 * 1024 || !file.type.startsWith('image/'))
      return setError('Choose an image up to 15 MB.')
    const url = URL.createObjectURL(file)
    setPhoto(url)
    setText('')
    setChoices([])
    void run('Reading photo…', async (signal) => {
      if (visual) {
        const results = await photoMatches(url, signal, setBusy)
        setChoices(results)
        if (!results.length) await readLabel(url, signal)
      } else {
        const raw = await readPhoto(url, signal, setBusy)
        setText(raw)
        if (!raw) setError('No text detected. Try a clearer picture.')
      }
    })
  }

  async function readLabel(url: string, signal: AbortSignal) {
    const raw = await readPhoto(url, signal, setBusy, true)
    const name = raw.replace(/\s+/g, ' ').trim()
    setText(name)
    if (!name) setError('No label detected. Type the product name or add photos in Stock.')
  }

  function askVision() {
    void run('Reading with AI…', async (signal) => {
      const image = new Image()
      image.src = photo
      await image.decode()
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      signal.throwIfAborted()
      const result = await recognizePhoto(canvas.toDataURL('image/jpeg', 0.8), visual ? 'product' : 'bill')
      if (!result) return setError('AI could not read the photo. Check the image or enter the text below.')
      setText(result)
    })
  }

  function review() {
    const lines = bill ? parseReceipt(text).items : visual ? [{ name: text.trim(), qty: 1 }] : parseOrder(text)
    if (!lines.length) return setError('No items detected. Check the text and format below.')
    if (lines.length > 100) return setError('Review up to 100 items at a time.')
    void run('Matching products…', async (signal) => {
      const result: Row[] = []
      for (let i = 0; i < lines.length; i += 4) {
        signal.throwIfAborted()
        result.push(...(await Promise.all(lines.slice(i, i + 4).map((line) => match(line, signal)))))
      }
      setRows(result)
    })
  }

  const problems = rows.map(({ product, qty }, i) => {
    if (!product) return 'Choose a product or remove this line.'
    if (!validQuantity(qty))
      return 'Enter a positive quantity in ' + product.unit + ' with up to 3 decimal places.'
    if (rows.slice(0, i).some((r) => r.product?.id === product.id))
      return 'Combine repeated products into one line.'
    const existing = cart.find((c) => c.product_id === product.id)
    const total = Number(qty) + Number(existing?.qty || 0)
    if (!allowNegativeStock && Number(total.toFixed(3)) > product.current_stock)
      return 'Only ' + product.current_stock + ' in stock, including any in the cart.'
    return ''
  })
  function price({ line, product }: Row) {
    const current = cart.find((c) => c.product_id === product?.id)
    if (current) return Number(current.price)
    return canEditPrice && !line.uncertain && line.price != null ? line.price : (product?.selling_price ?? 0)
  }
  function update(i: number, row: Row) {
    setRows(rows.map((r, j) => (j === i ? row : r)))
  }
  return (
    <dialog
      ref={modal}
      onCancel={close}
      aria-labelledby="entry-title"
      className="m-auto max-h-[90dvh] w-[94vw] max-w-xl overflow-y-auto rounded-2xl bg-white p-4 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 id="entry-title" className="text-lg font-semibold">
          {mode}
        </h2>
        <button type="button" aria-label="Close" className="btn-outline" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {!rows.length ? (
        <fieldset disabled={!!busy} className="min-w-0 space-y-3">
          {mode === 'Voice' && (
            <VoiceOrder
              listening={listening}
              setListening={setListening}
              append={(line) => {
                setError('')
                setText((prev) => [prev, line].filter(Boolean).join('\n'))
              }}
            />
          )}
          {mode === 'WhatsApp' && (
            <p>
              Paste just the order items. Separate them with commas or new lines. Remove contact details before
              matching.
            </p>
          )}
          {(bill || visual) && (
            <>
              <p>
                {bill
                  ? 'Use a clear photo of a printed English bill. Correct any misread or missing lines below.'
                  : 'Frame one product like its photo in Stock. Compare the closest matches before adding.'}{' '}
                {vision
                  ? 'Local matching runs first. Using AI sends this photo to your configured provider.'
                  : 'Photos stay on this device.'}
              </p>
              <input hidden type="file" accept="image/*" capture="environment" ref={camera} onChange={choose} />
              <input hidden type="file" accept="image/*" ref={gallery} onChange={choose} />
              <div className="flex flex-wrap gap-2">
                <button className="btn" type="button" onClick={() => camera.current?.click()}>
                  <Camera size={16} />
                  Take photo
                </button>
                <button className="btn-outline" type="button" onClick={() => gallery.current?.click()}>
                  <ImagePlus size={16} />
                  Upload photo
                </button>
              </div>
              {photo && (
                <a href={photo} target="_blank" rel="noopener noreferrer" className="block">
                  <img src={photo} alt="Selected photo" className="mx-auto max-h-44 rounded-lg" />
                </a>
              )}
              {visual && photo && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => run('Reading label…', (signal) => readLabel(photo, signal))}
                >
                  Read package label
                </button>
              )}
              {vision && photo && (
                <button type="button" className="btn-outline" onClick={askVision}>
                  {visual ? 'Send photo to AI for identification' : 'Send bill to AI to read handwriting'}
                </button>
              )}
              {choices.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="btn-outline w-full justify-start text-left"
                  onClick={() => setRows([select({ name: p.name, qty: 1 }, p)])}
                >
                  <img src={p.image_url!} alt="" className="h-12 w-12 object-contain" />
                  {p.name} · {p.sku} · {money(p.selling_price)}
                </button>
              ))}
            </>
          )}
          <label className="block">
            {bill
              ? 'Bill text · name, quantity, rate and amount separated by spaces'
              : visual
                ? 'Product name · keep just the name or SKU'
                : 'Order items'}
            <textarea
              className="input mt-1"
              rows={bill ? 7 : 4}
              maxLength={20000}
              value={text}
              placeholder={
                bill
                  ? 'Rice 2 50 100\nMilk 1 40 40'
                  : visual
                    ? 'Product name or SKU'
                    : '2 kg rice, 3 packets of biscuits'
              }
              onChange={(e) => {
                setText(e.target.value)
                setError('')
              }}
            />
          </label>
          <button type="button" className="btn w-full" disabled={listening || !text.trim()} onClick={review}>
            Review items
          </button>
        </fieldset>
      ) : (
        <div className="space-y-3">
          <p>
            Check each product, unit and price. Existing cart prices are kept.{' '}
            {bill && 'Only item lines are imported. Check missing items, taxes and discounts at checkout.'}
          </p>
          {rows.map(({ line, product, qty }, i) => (
            <div key={i} className="space-y-2 rounded-xl border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="break-words">
                  {line.qty} {line.unit} {line.name} {line.price != null && ' · ' + money(line.price)}{' '}
                  {line.uncertain && ' · Check scanned figures'}
                </span>
                <button
                  type="button"
                  className="btn-outline"
                  aria-label={'Remove ' + line.name}
                  onClick={() => setRows(rows.filter((_, j) => i !== j))}
                >
                  <X size={16} />
                </button>
              </div>
              <ProductSelect
                remote
                sale
                products={product ? [product] : []}
                suggestion={line.name}
                value={product?.id || ''}
                onChange={(_, p) => update(i, select(line, p))}
              />
              <div className="flex flex-wrap items-center gap-2">
                <label>
                  Qty{' '}
                  <input
                    className="input inline-block w-24"
                    inputMode="decimal"
                    value={qty}
                    onChange={(e) => update(i, { line, product, qty: e.target.value })}
                  />
                </label>
                {product && (
                  <span>
                    {product.unit} × {money(price(rows[i]))}
                  </span>
                )}
              </div>
              {problems[i] && <p className="text-xs text-amber-700 dark:text-amber-300">{problems[i]}</p>}
            </div>
          ))}
          <div className="flex justify-between gap-2">
            <button type="button" className="btn-outline" onClick={() => setRows([])}>
              Back
            </button>
            <button
              type="button"
              className="btn"
              disabled={disabled || problems.some(Boolean)}
              onClick={() => {
                for (const row of rows) addToCart(row.product!, Number(row.qty), price(row))
                close()
              }}
            >
              Add to cart ({rows.length})
            </button>
          </div>
        </div>
      )}
      {busy && (
        <p role="status" className="mt-2">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </dialog>
  )
}
