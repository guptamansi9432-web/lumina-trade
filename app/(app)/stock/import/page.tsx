'use client'
import Link from 'next/link'
import { useState, useTransition } from 'react'
import { columns, productRow, type ImportRow } from '@/lib/import-products'
import { exportXlsx } from '@/lib/export'
import { importProducts } from '../actions'

export default function ImportPage() {
  const [rows, setRows] = useState<ImportRow[]>([])
  const [status, setStatus] = useState('')
  const [pending, start] = useTransition()
  async function preview(file: File) {
    setRows([])
    setStatus('')
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a workbook under 2 MB.')
      const excel = await import('xlsx')
      const book = excel.read(await file.arrayBuffer(), { type: 'array', sheets: 0, sheetRows: 502 })
      const sheet = book.Sheets[book.SheetNames[0]]
      if (Object.values(sheet).some(cell => cell?.f)) throw new Error('Replace formulas with values before importing.')
      const [head, ...body] = excel.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' })
      if (head?.join('|') !== columns.join('|')) throw new Error('Use the template columns in their original order.')
      if (!body.length || body.length > 500) throw new Error('Use 1 to 500 rows per workbook.')
      const seen = new Set<string>()
      setRows(body.map((cells, i) => {
        const obj = Object.fromEntries(columns.map((key, j) => [key, cells[j]?.trim()]))
        const blank = columns.find(key => key !== 'barcode' && !obj[key])
        if (blank) throw new Error('Row ' + (i + 2) + ' is missing ' + blank)
        const parsed = productRow.safeParse(obj)
        if (!parsed.success) throw new Error('Check ' + parsed.error.issues[0].path.join('.') + ' on row ' + (i + 2))
        for (const code of new Set([parsed.data.sku.toLowerCase(), parsed.data.barcode.toLowerCase()])) {
          if (!code) continue
          if (seen.has(code)) throw new Error('Duplicate SKU or barcode on row ' + (i + 2))
          seen.add(code)
        }
        return parsed.data
      }))
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Cannot read this workbook.') }
  }
  return <div className="space-y-5">
    <Link className="text-sm text-brand" href="/stock">← Stock management</Link>
    <h1 className="text-2xl font-bold">Import products</h1>
    <div className="card space-y-4 p-5">
      <p className="text-sm">Use the first sheet for up to 500 new products. Keep SKU and barcode columns as text to preserve leading zeros. Use 0 for empty amounts. Only barcode is optional.</p>
      <button className="btn-outline" onClick={() => void exportXlsx('Products', columns, [], 'products-template')}>Download Excel template</button>
      <input aria-label="Product workbook" className="input" type="file" accept=".xlsx" disabled={pending}
        onChange={e => { const f = e.target.files?.[0]; if (f) start(() => preview(f)); e.target.value = '' }} />
      <p role="status" className="text-sm">{pending ? 'Processing…' : status}</p>
    </div>
    {!!rows.length && <><div className="card max-h-96 overflow-auto">
      <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100 dark:bg-slate-800"><tr>{columns.map(k => <th className="p-3" key={k}>{k}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.sku} className="border-t">{columns.map(k => <td className="p-3" key={k}>{r[k]}</td>)}</tr>)}</tbody></table></div>
      <button className="btn" disabled={pending} onClick={() => start(async () => {
        const result = await importProducts(rows)
        if (result.error) setStatus(result.error)
        else { setRows([]); setStatus(result.count + ' products imported. Opening stock has been recorded.') }
      })}>Import {rows.length} products</button></>}
  </div>
}
