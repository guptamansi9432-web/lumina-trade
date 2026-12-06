'use client'
export type Cell = string | number

export async function exportPdf(title: string, head: string[], rows: Cell[][], o: { meta?: string[]; totals?: [string, string][]; file?: string } = {}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF(); doc.setFontSize(16); doc.text(title, 14, 18); doc.setFontSize(9); let y = 25
  o.meta?.forEach((l) => { doc.text(l, 14, y); y += 5 })
  autoTable(doc, { startY: y + 2, head: [head], body: rows.map((r) => r.map(String)), styles: { fontSize: 8 }, headStyles: { fillColor: [76, 11, 176] } })
  let fy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  o.totals?.forEach(([k, v]) => { doc.text(k, 130, fy); doc.text(v, 196, fy, { align: 'right' }); fy += 6 })
  doc.save((o.file ?? title) + '.pdf')
}

export async function exportXlsx(title: string, head: string[], rows: Cell[][], file?: string) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), title.replace(/[\\/?*[\]:]/g, '').slice(0, 30))
  XLSX.writeFile(wb, (file ?? title) + '.xlsx')
}
