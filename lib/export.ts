'use client'
export type Cell = string | number

export async function exportPdf(title: string, head: string[], rows: Cell[][], o: { meta?: string[]; totals?: [string, string][]; file?: string } = {}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF(); doc.setFontSize(16); doc.text(title, 14, 18); doc.setFontSize(9); let y = 25
  o.meta?.forEach((l) => { doc.text(l, 14, y); y += 5 })
  autoTable(doc, { startY: y + 2, head: [head], body: rows.map((r) => r.map(String)), styles: { fontSize: 8 }, headStyles: { fillColor: [76, 11, 176] } })
  let fy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  o.totals?.forEach(([k, v]) => {
    if (fy > doc.internal.pageSize.getHeight() - 12) { doc.addPage(); fy = 15 }
    doc.text(k, 90, fy, { maxWidth: 62 })
    doc.text(v, 196, fy, { align: 'right' })
    fy += 6 * doc.splitTextToSize(k, 62).length
  })
  doc.save((o.file ?? title) + '.pdf')
}

export async function exportXlsx(title: string, head: string[], rows: Cell[][], file?: string, meta?: string[], totals?: [string,string][]) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([head])
  for (let i = 0; i < rows.length; i += 1000) {
    XLSX.utils.sheet_add_aoa(sheet, rows.slice(i, i + 1000), { origin: -1 })
  }
  if (totals?.length) XLSX.utils.sheet_add_aoa(sheet, [[], ...totals], { origin: -1 })
  if (meta?.length) XLSX.utils.sheet_add_aoa(sheet, [[], ...meta.map(line => [line])], { origin: -1 })
  sheet['!cols'] = head.map(label => ({ wch: Math.max(16, label.length + 3) }))
  XLSX.utils.book_append_sheet(wb, sheet, title.replace(/[\\/?*[\]:]/g, '').slice(0, 30))
  XLSX.writeFile(wb, (file ?? title) + '.xlsx', { compression: true })
}
