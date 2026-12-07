'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Archive, LayoutDashboard, Lightbulb, LogOut, Menu, Receipt, ShoppingCart, X } from 'lucide-react'
import Sidebar, { NAV_ITEMS } from '@/components/Sidebar'
import ThemeToggle from '@/components/ThemeToggle'
import { logout } from '@/app/(auth)/actions'

const TABS = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/stock', label: 'Stock', icon: Archive },
  { href: '/sales', label: 'Sales', icon: Receipt },
  { href: '/purchases', label: 'Purchases', icon: ShoppingCart },
] as const

export default function AppShell({
  name,
  role,
  avatarUrl,
  children,
}: {
  name: string
  role?: string | null
  avatarUrl?: string | null
  children: React.ReactNode
}) {
  const path = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
  }, [path])

  const isTabRoute = TABS.some((t) => path === t.href || path.startsWith(t.href + '/'))

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1">
        <header className="print:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 md:justify-end md:px-8 md:py-3">
          <div className="flex items-center gap-2.5 md:hidden">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-2 -ml-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu size={20} />
            </button>
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="rounded-lg bg-[#4c0bb0] p-1.5 text-white"><Lightbulb size={16} /></div>
              <span className="font-bold tracking-tight">Apna Mart</span>
            </Link>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeToggle />
            <div className="text-right text-sm">
              <div className="max-w-[125px] truncate font-semibold sm:max-w-none">{name}</div>
              {role && <div className="text-xs capitalize text-slate-500 dark:text-slate-400">{role}</div>}
            </div>
            {avatarUrl && <img src={avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />}
          </div>
        </header>
        <div className="p-4 pb-24 md:p-8">{children}</div>
      </main>

      {open && (
        <div className="fixed inset-0 z-40 flex md:hidden print:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex shrink-0 items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-[#4c0bb0] p-2 text-white"><Lightbulb size={18} /></div>
                <div>
                  <div className="font-bold leading-4">Apna Mart</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Inventory & Trade</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X size={18} />
              </button>
            </div>
            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = path === href || path.startsWith(href + '/')
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${active ? 'bg-brand-soft text-brand' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                  >
                    <Icon size={18} />{label}
                  </Link>
                )
              })}
            </nav>
            <form action={logout} className="mt-2 shrink-0 border-t pt-3">
              <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50">
                <LogOut size={18} />Logout
              </button>
            </form>
          </aside>
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        className="print:hidden fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = path === href || path.startsWith(href + '/')
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${active ? 'text-brand' : 'text-slate-500 dark:text-slate-400'}`}
            >
              <Icon size={19} />
              <span>{label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${open || !isTabRoute ? 'text-brand' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <Menu size={19} />
          <span>More</span>
        </button>
      </nav>
    </div>
  )
}
