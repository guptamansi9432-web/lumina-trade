'use client'
import { useActionState, useEffect, useRef } from 'react'
import { Lock, Plus, Tag, X } from 'lucide-react'
import ActionButton from '@/components/ActionButton'
import { createCategory, deleteCategory } from '@/app/(app)/stock/actions'

type Category = { id: string; name: string; productCount: number }

export default function CategoryManager({ categories }: { categories: Category[] }) {
  const [state, action, pending] = useActionState(createCategory, undefined)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (state?.message) formRef.current?.reset()
  }, [state])

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tag size={16} className="text-brand" />
          <h2 className="font-semibold">Categories</h2>
          <span className="badge bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{categories.length}</span>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">Only empty categories can be deleted; categories with products are locked.</span>
      </div>
      <form ref={formRef} action={action} className="flex flex-wrap items-center gap-2">
        <input name="name" placeholder="New category name (e.g. Electronics, Groceries)…" className="input max-w-sm" required />
        <button className="btn" disabled={pending}><Plus size={16} />{pending ? 'Adding…' : 'Add Category'}</button>
        {state?.error && <span className="text-sm text-red-600 dark:text-red-400">{state.error}</span>}
        {state?.message && <span className="text-sm text-green-700 dark:text-green-400">{state.message}</span>}
      </form>
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span>{c.name}</span>
            <span className="text-slate-400 dark:text-slate-500">({c.productCount})</span>
            {c.productCount > 0 ? (
              <span title="Cannot delete: category contains products" className="text-slate-400 dark:text-slate-500">
                <Lock size={12} />
              </span>
            ) : (
              <ActionButton
                action={deleteCategory}
                fields={{ id: c.id }}
                confirm={`Delete empty category "${c.name}"?`}
                label={`Delete ${c.name}`}
                className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
              >
                <X size={13} />
              </ActionButton>
            )}
          </span>
        ))}
        {!categories.length && <span className="text-xs text-slate-400 dark:text-slate-500">No categories added yet.</span>}
      </div>
    </div>
  )
}
