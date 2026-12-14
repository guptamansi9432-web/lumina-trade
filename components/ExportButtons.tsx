'use client'
import { useState, useTransition } from 'react'
import { FileDown, Table2, Printer } from 'lucide-react'
import { exportPdf, exportXlsx, type Cell } from '@/lib/export'
export default function ExportButtons(p: { title: string; head: string[]; rows: Cell[][]; meta?: string[]; totals?: [string, string][]; file?: string; pdfOnly?: boolean; print?: boolean }) {
  const [pending, start] = useTransition()
  const [message, setMessage] = useState('')
  function download(format: 'pdf' | 'xlsx') {
    start(async () => {
      setMessage('')
      try {
        if (format === 'pdf') await exportPdf(p.title, p.head, p.rows, p)
        else await exportXlsx(p.title, p.head, p.rows, p.file, p.meta, p.totals)
        setMessage('Download requested')
      } catch {
        setMessage('Could not export. Try a smaller date range.')
      }
    })
  }
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {p.print && <button type="button" className="btn-outline" onClick={() => window.print()}><Printer size={16} />Print</button>}
      <button type="button" className="btn-outline" disabled={pending} onClick={() => download('pdf')}><FileDown size={16} />{p.pdfOnly ? 'Download PDF' : 'Export PDF'}</button>
      {!p.pdfOnly && <button type="button" className="btn" disabled={pending} onClick={() => download('xlsx')}><Table2 size={16} />Export Excel</button>}
      <span className="self-center text-xs" role="status">{pending ? 'Preparing file…' : message}</span>
    </div>
  )
}
