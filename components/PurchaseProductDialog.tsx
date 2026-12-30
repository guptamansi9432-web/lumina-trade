'use client'
import { useEffect, useRef, useState } from 'react'
import { createPurchaseProduct } from '@/app/(app)/stock/actions'
import { PRODUCT_UNITS } from '@/lib/units'
import type { SelectableProduct } from './ProductSelect'

export default function PurchaseProductDialog({ name, price, onCancel, onCreated }: {
  name: string
  price: string
  onCancel: () => void
  onCreated: (product: SelectableProduct) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="new-product-title"
      className="card m-auto w-[calc(100%-2rem)] max-w-lg p-5 text-inherit backdrop:bg-black/50"
      onCancel={event => {
        event.preventDefault()
        if (!pending) onCancel()
      }}>
      <h2 id="new-product-title" className="text-lg font-bold">Add product to stock</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        The product is saved immediately. Stock increases when you save the purchase.
      </p>
      <form className="mt-4 space-y-4" onSubmit={async event => {
        event.preventDefault()
        if (pending) return
        const data = new FormData(event.currentTarget)
        setPending(true)
        setError('')
        try {
          const result = await createPurchaseProduct(data)
          if (result.product) onCreated(result.product)
          else setError(result.error || 'Could not add product.')
        } catch {
          setError('Could not confirm the save. Check stock before trying again.')
        } finally {
          setPending(false)
        }
      }}>
        <fieldset disabled={pending} className="grid grid-cols-2 gap-3">
          <label className="col-span-2"><span className="label">Product name</span>
            <input className="input" name="name" defaultValue={name} required autoFocus />
          </label>
          <label><span className="label">SKU (optional)</span>
            <input className="input" name="sku" placeholder="Auto-generated" />
          </label>
          <label><span className="label">Unit</span>
            <select className="input" name="unit" defaultValue="pcs">
              {PRODUCT_UNITS.map(unit => <option key={unit}>{unit}</option>)}
            </select>
          </label>
          <label className="col-span-2"><span className="label">Barcode</span>
            <input className="input" name="barcode" placeholder="Leave blank to generate automatically" />
          </label>
          <label><span className="label">Purchase price</span>
            <input className="input" name="purchase_price" type="number" inputMode="decimal" min="0" step="0.01" required defaultValue={price} />
          </label>
          <label><span className="label">Selling price</span>
            <input className="input" name="selling_price" type="number" inputMode="decimal" min="0" step="0.01" required />
          </label>
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-outline" disabled={pending} onClick={onCancel}>Cancel</button>
          <button className="btn" disabled={pending}>{pending ? 'Adding…' : 'Add and select'}</button>
        </div>
      </form>
    </dialog>
  )
}
