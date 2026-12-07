'use client'
import { FileDown, Table2, Printer } from 'lucide-react'
import { exportPdf, exportXlsx, type Cell } from '@/lib/export'
export default function ExportButtons(p: { title: string; head: string[]; rows: Cell[][]; meta?: string[]; totals?: [string, string][]; file?: string; pdfOnly?: boolean; print?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {p.print && <button type="button" className="btn-outline" onClick={() => window.print()}><Printer size={16} />Print</button>}
      <button type="button" className="btn-outline" onClick={() => void exportPdf(p.title, p.head, p.rows, p)}><FileDown size={16} />{p.pdfOnly ? 'Download PDF' : 'Export PDF'}</button>
      {!p.pdfOnly && <button type="button" className="btn" onClick={() => void exportXlsx(p.title, p.head, p.rows, p.file)}><Table2 size={16} />Export Excel</button>}
    </div>
  )
}
