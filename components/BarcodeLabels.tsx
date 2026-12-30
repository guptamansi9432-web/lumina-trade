'use client'
import { useMemo, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import JsBarcode from 'jsbarcode'
import { Printer } from 'lucide-react'

export default function BarcodeLabels({ code, name }: { code: string; name: string }) {
  const [copies, setCopies] = useState('1')
  const [printing, setPrinting] = useState(false)
  const count = Number(copies)
  const valid = Number.isInteger(count) && count >= 1 && count <= 500
  const bars = useMemo(() => {
    const result = { encodings: [] as { data: string }[] }
    JsBarcode(result, code, { format: 'CODE128' })
    return result.encodings.map(part => part.data).join('')
  }, [code])
  // Leave a quiet zone of 12 modules at both ends. Expand long custom codes.
  const modules = bars.length + 24
  const width = Math.min(180, Math.max(60, Math.ceil(modules * 0.35)))
  const path = Array.from(bars.matchAll(/1+/g), run =>
    `M${run.index! + 12} 0h${run[0].length}v1H${run.index! + 12}Z`).join('')
  const label = (
    <div className="inline-block max-w-full break-inside-avoid border border-dashed border-slate-300 bg-white py-2 text-center align-top text-black"
      style={{ width: width + 'mm' }}>
      <div className="truncate px-2 text-xs font-semibold">{name}</div>
      <svg aria-label={'Barcode ' + code} role="img" viewBox={`0 0 ${modules} 1`} preserveAspectRatio="none" className="my-1 h-[14mm] w-full">
        <path d={path} fill="black" />
      </svg>
      <div className="break-all font-mono text-xs">{code}</div>
    </div>
  )

  function print() {
    window.addEventListener('afterprint', () => setPrinting(false), { once: true })
    flushSync(() => setPrinting(true))
    window.print()
  }

  return <section className="card flex flex-wrap items-center gap-5 p-4">
    {label}
    <div className="space-y-2">
      <h2 className="font-semibold">Barcode labels</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label><span className="label">Copies</span>
          <input type="number" min="1" max="500" className="input w-24" value={copies} onChange={e => setCopies(e.target.value)} />
        </label>
        <button type="button" className="btn" disabled={!valid} onClick={print}><Printer size={16} />Print labels</button>
      </div>
      <p className="text-xs text-slate-500">{valid ? 'Print at 100% scale with headers and footers off.' : 'Choose 1 to 500 copies.'}</p>
    </div>
    {printing && createPortal(<div id="barcode-sheet" className="hidden print:block">
      {Array.from({ length: count }, (_, i) => <span key={i}>{label}</span>)}
    </div>, document.body)}
  </section>
}
