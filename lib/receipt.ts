export type ReceiptLine = { name: string; code?: string; qty: number; price: number; uncertain: boolean }

function billDate(text: string) {
  const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
  const dated = text.replace(/\b(\d{1,2})[ ./-]([a-z]{3})[ ./-](\d{4}|\d{2})\b/gi,
    (_, day, month, year) => [day, months.indexOf(month.toLowerCase()) + 1, year].join('-'))
  const match = dated.match(/\b(\d{4}|\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/)
  if (!match) return
  const [, a, month, b] = match
  const [year, day] = a.length === 4 ? [a, b] : [b.padStart(4, '20'), a]
  const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
  const date = new Date(iso)
  if (Number.isFinite(date.valueOf()) && date.toISOString().startsWith(iso)) return iso
}

const lastAmount = (line: string) => {
  const value = line.match(/(\d+(?:\.\d{1,2})?)\s*\/?-?$/)?.[1]
  return value ? Number(value) : undefined
}

function item(line: string, mrpFirst: boolean, inTable: boolean): ReceiptLine | undefined {
  const tail = line.replace(/(\d)(?:kg|pcs?|nos?)\s+/gi, '$1 ')
    .replace(/\s+(?:kg|pcs?|nos?|x|@)\s+/gi, ' ')
    .match(/^(.+?)\s+((?:(?:\d+(?:\.\d+)?|\.\d+)\s+){0,4}\d+(?:\.\d{1,2})?)$/)
  if (!tail) return
  const code = tail[1].match(/(?:^|\s)(\d{8,14})\b/)?.[1]
  const name = tail[1].replace(/^\d{1,3}[.)]?\s+/, '').replace(code ?? '', '').replace(/\s+/g, ' ').trim()
  const nums = tail[2].split(' ').map(Number)
  if (!/[a-z]/i.test(name) || (!inTable && nums.length < 3)) return
  const amount = nums.at(-1)!
  const rate = nums.at(-2)!
  // MRP can be printed before or after quantity. Verify against the line amount.
  const candidates = nums.slice(0, -2).reverse()
  if (!mrpFirst && candidates.length > 1) [candidates[0], candidates[1]] = [candidates[1], candidates[0]]
  const qty = candidates.find(q => q > 0 && Math.abs(q * rate - amount) < 0.011)
  if (qty !== undefined) return { name, code, qty, price: rate, uncertain: false }
  const count = nums.length === 2 && rate > 0 ? rate : 1
  return { name, code, qty: count, price: Math.round(amount * 100 / count) / 100, uncertain: true }
}

export function parseReceipt(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.replace(/(\d),(?=\d)/g, '$1')
    .replace(/₹|\b(?:rs\.?|inr)\s*(?=\d)/gi, ' ').replace(/[|:]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const top = lines.slice(0, 12).join('\n')
  const supplier = /\bd[\s-]*mart\b|avenue supermarts/i.test(top) ? 'DMart' :
    lines.slice(0, 4).find(l => /^[a-z][a-z .&'-]{2,65}$/i.test(l) && !/invoice|bill|receipt|welcome|qty|description/i.test(l)) ?? ''
  const reference = top.match(/\b(?:bill|invoice|receipt)\s*(?:no\.?|number|#)\s*([a-z0-9/-]*\d[a-z0-9/-]*)/i)?.[1]
  const items: ReceiptLine[] = []
  let total: number | undefined, subtotal: number | undefined
  let discount = 0, charges = 0, tax = 0, componentTax = 0
  let table = false, ended = false, mrpFirst = false, wrapped = ''
  for (const line of lines) {
    if (line.length > 300) continue
    const amount = lastAmount(line)
    if (/^(?:sub\s*total|gross amount)\b/i.test(line)) { subtotal = amount; ended = true; continue }
    if (/^(?:bill amount|grand\s*total|net (?:amount|total|payable)|amount payable|total(?: amount| payable)?)\b/i.test(line)
        && !/qty|quantity|items|savings?|tax|gst|discount/i.test(line)) {
      if (amount != null) total = amount
      ended = true
      continue
    }
    if (/^(?:bill |total )?discount\b/i.test(line)) { discount = amount ?? 0; continue }
    if (/^(?:delivery|freight|packing|shipping|additional charges)\b/i.test(line)) { charges += amount ?? 0; continue }
    if (/^(?:total )?(?:gst|tax)\b/i.test(line)) { tax = amount ?? 0; continue }
    if (/^[cis]gst\b/i.test(line)) { componentTax += amount ?? 0; continue }
    if ((items.length || table) && /^(?:cash|card|upi|change|you saved|savings|thank|payment|round off)\b/i.test(line)) { ended = true; continue }
    if (ended) continue
    if (amount == null && /\b(?:qty|quantity|mrp|rate|description|item)\b/i.test(line)) {
      table = true
      mrpFirst = /mrp.*(?:qty|quantity)/i.test(line)
      continue
    }
    if (/^(?:gstin|bill|phone|mobile|invoice|date|time|hsn|total|taxable)\b/i.test(line)) continue
    if (/^[-=*_ ]+$/.test(line)) continue
    const numeric = /^[\d.]/.test(line) && !/[a-z]/i.test(line.replace(/(?:pcs?|nos?|kg|x)/gi, ''))
    const combined = wrapped && (numeric || /^\d{8,14}$/.test(wrapped)) ? wrapped + ' ' + line : line
    const row = item(combined, mrpFirst, table)
    if (row) items.push(row)
    wrapped = table && !row && (/[a-z]/i.test(combined) || /^\d{8,14}$/.test(combined)) ? combined.slice(-250) : ''
  }
  const sum = subtotal ?? items.reduce((s, r) => s + r.price * r.qty, 0)
  // Supermarket prices commonly include GST and already reflect MRP savings.
  const matches = (n: number) => total != null && Math.abs(total - n) < 0.01
  if (matches(sum + charges)) discount = 0
  const base = sum + charges - discount
  const extraTax = matches(base + (tax || componentTax)) ? tax || componentTax : 0
  const method = lines.map(l => l.match(/^(?:payment(?: mode| method)? |paid by )?(cash|upi|card)\b/i)?.[1]).find(Boolean)?.toLowerCase()
  return { supplier, reference, date: billDate(lines.find(l => /\bdate\b/i.test(l)) ?? '') ?? billDate(top), items, total, discount, charges, tax: extraTax, method }
}

export type Receipt = ReturnType<typeof parseReceipt>
