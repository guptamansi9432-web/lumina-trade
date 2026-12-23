import { describe, distance } from './photo-features'
import { createClient } from './supabase/client'

// Compare both overall colours and their layout. The second crop tolerates
// some extra background around the package in a phone photo.
async function features(url: string, crop: number) {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 48
  const ctx = canvas.getContext('2d')!
  const w = image.naturalWidth,
    h = image.naturalHeight
  ctx.drawImage(image, w * crop, h * crop, w * (1 - 2 * crop), h * (1 - 2 * crop), 0, 0, 48, 48)
  return describe(ctx.getImageData(0, 0, 48, 48).data)
}

export async function photoMatches(url: string, signal: AbortSignal, progress: (s: string) => void) {
  const db = createClient()
  const inputs = await Promise.all([features(url, 0), features(url, 0.12)])
  const best: { id: string; score: number }[] = []
  let after = ''
  for (let count = 0; ; ) {
    signal.throwIfAborted()
    let query = db
      .from('products')
      .select('id,image_url')
      .is('deleted_at', null)
      .not('image_url', 'is', null)
      .order('id')
      .limit(24)
    if (after) query = query.gt('id', after)
    const { data, error } = await query.abortSignal(signal)
    if (error) throw error
    if (!data?.length) break
    for (const product of data) {
      signal.throwIfAborted()
      after = product.id
      if (!product.image_url?.startsWith('data:image/jpeg;base64,')) continue
      const sample = await features(product.image_url, 0).catch(() => null)
      if (!sample) continue
      best.push({ id: product.id, score: Math.min(...inputs.map((input) => distance(input, sample))) })
      best.sort((a, b) => a.score - b.score)
      best.length = Math.min(5, best.length)
    }
    count += data.length
    progress('Compared ' + count + ' catalog photos…')
    if (data.length < 24) break
  }
  if (!best.length) return []
  const ids = best.map((item) => item.id)
  const { data, error } = await db
    .from('products')
    .select('id,name,sku,unit,selling_price,purchase_price,current_stock,image_url')
    .is('deleted_at', null)
    .in('id', ids)
    .abortSignal(signal)
  if (error) throw error
  return data.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}
