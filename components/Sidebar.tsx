'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Plus, LayoutDashboard, Archive, Receipt, ShoppingCart, Layers, History, FileText, User, LogOut, Lightbulb, Users, Truck, BarChart3 } from 'lucide-react'
import { POS_PATH, isActiveRoute } from '@/lib/navigation'
import { logout } from '@/app/(auth)/actions'

export const POS_ITEM = { href: POS_PATH, label: 'New Sale', icon: Plus } as const

export const NAV_ITEMS = [
  POS_ITEM,
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/stock', label: 'Stock Management', icon: Archive },
  { href: '/sales', label: 'Sales', icon: Receipt },
  { href: '/purchases', label: 'Purchases', icon: ShoppingCart },
  { href: '/other-stock', label: 'Other Stock', icon: Layers },
  { href: '/history', label: 'History', icon: History },
  { href: '/expenses', label: 'Expenses', icon: FileText },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/suppliers', label: 'Suppliers', icon: Truck },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/profile', label: 'Profile', icon: User },
] as const

export default function Sidebar() {
  const path = usePathname()
  return (
    <aside className="print:hidden hidden md:flex sticky top-0 h-screen w-64 shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex shrink-0 items-center gap-3 px-2">
        <div className="rounded-lg bg-[#4c0bb0] p-2 text-white"><Lightbulb size={18} /></div>
        <div><div className="font-bold leading-4">Apna Mart</div><div className="text-xs text-slate-500 dark:text-slate-400">Inventory & Trade</div></div>
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActiveRoute(path, href)
          return (
            <Link key={href} href={href} aria-current={active ? 'page' : undefined} prefetch={false}
              className={href === POS_PATH ? 'btn mb-3 w-full py-3' : `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active ? 'bg-brand-soft text-brand' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              <Icon size={18} />{label}
            </Link>
          )
        })}
      </nav>
      <form action={logout} className="mt-2 shrink-0 border-t border-slate-100 pt-3 dark:border-slate-800">
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50">
          <LogOut size={18} />Logout</button>
      </form>
    </aside>
  )
}
