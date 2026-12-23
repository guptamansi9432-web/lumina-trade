export type RequestLine = {
  name: string
  qty: number
  unit?: string
  price?: number
  code?: string
  uncertain?: boolean
}

const numbers =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  )
const units = new Map(
  Object.entries({
    kg: 'kg',
    kilo: 'kg',
    kilogram: 'kg',
    gram: 'g',
    gm: 'g',
    g: 'g',
    litre: 'L',
    liter: 'L',
    l: 'L',
    ml: 'ml',
    piece: 'pcs',
    pc: 'pcs',
    pack: 'pack',
    packet: 'pack',
    bottle: 'bottle',
    box: 'box',
    boxes: 'box',
    dozen: 'dozen',
    sachet: 'sachet',
  }),
)

function unitOf(word: string) {
  const key = word.toLowerCase()
  return units.get(key) ?? units.get(key.replace(/s$/, ''))
}

export function parseOrder(text: string): RequestLine[] {
  return text
    .replace(/\b[a-z]+(?=\s|$|[,;.!])/gi, (word) => {
      const n = numbers.indexOf(word.toLowerCase())
      return n < 0 ? word : String(n)
    })
    .split(/[,;\n]+|\s+(?:and|plus)\s+(?=\d)/i)
    .flatMap((source) => {
      const line = source
        .trim()
        .replace(/^[•*]\s*|^\d+[.)]\s+/, '')
        .replace(/^(?:please\s+)?(?:send|add|give me|i need|i want)\s+/i, '')
        .replace(/[.!]+$/, '')
        .trim()
      if (!line) return []
      const first = line.match(/^(\d+(?:\.\d+)?)(?:\s+[x×]\s+|[x×]\s*|\s+|(?=[a-z]+\s))(.+)$/i)
      const last = line.match(/^(.+?)\s+(?:[x×]\s*)?(\d+(?:\.\d+)?)(?:\s*([a-z]+))?$/i)
      if (first && !/^\d{8,}/.test(line)) {
        const rest = first[2].trim()
        const word = rest.split(/\s/)[0]
        const unit = unitOf(word)
        const name = unit
          ? rest
              .slice(word.length)
              .trim()
              .replace(/^of\s+/i, '')
          : rest
        if (name && (/^\d+\s/.test(line) || unit || /^\d+(?:\.\d+)?(?:[x×]|\s)/i.test(line)))
          return [{ name, qty: Number(first[1]), unit }]
      }
      if (last && (!last[3] || unitOf(last[3])))
        return [{ name: last[1], qty: Number(last[2]), unit: last[3] && unitOf(last[3]) }]
      return [{ name: line, qty: 1 }]
    })
}

export function saleQuantity(line: RequestLine, unit: string) {
  if (!line.unit || line.unit === unit) return line.qty
  if ((line.unit === 'g' && unit === 'kg') || (line.unit === 'ml' && unit === 'L')) return line.qty / 1000
  if ((line.unit === 'kg' && unit === 'g') || (line.unit === 'L' && unit === 'ml')) return line.qty * 1000
  return undefined
}

export function validQuantity(qty: string) {
  return /^\d+(?:\.\d{1,3})?$/.test(qty) && Number(qty) > 0 && Number.isSafeInteger(Math.round(Number(qty) * 1000))
}
