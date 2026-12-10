'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

const LINKS = [
  { href: '/school/dashboard', label: 'Dashboard' },
  { href: '/school/setup', label: 'Setup' },
  { href: '/school/setup/year-end', label: 'Year-end' },
  { href: '/school/teachers', label: 'Teachers' },
  { href: '/school/students', label: 'Students' },
  { href: '/school/invites', label: 'Invites' },
  { href: '/school/reports', label: 'Reports' },
  { href: '/school/safety', label: 'Safety' },
  { href: '/school/branding', label: 'Branding' },
  { href: '/school/account', label: 'Account' },
]

function navClass(active: boolean) {
  return `flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
    active
      ? 'bg-blue-50 text-blue-800 dark:bg-slate-800 dark:text-cyan-200'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  }`
}

export function SchoolNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)

  if (!mobile) {
    return (
      <nav aria-label="School navigation" className="flex-1 space-y-1 px-3 py-4">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} aria-current={pathname === link.href ? 'page' : undefined} className={navClass(pathname === link.href)}>
            {link.label}
          </Link>
        ))}
      </nav>
    )
  }

  const quickLinks = LINKS.slice(0, 3)
  const overflowLinks = LINKS.slice(3)
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900" aria-label="Mobile school navigation">
      <div className="grid grid-cols-4 gap-1">
        {quickLinks.map((link) => (
          <Link key={link.href} href={link.href} aria-current={pathname === link.href ? 'page' : undefined} className={`${navClass(pathname === link.href)} justify-center px-1 text-xs`}>
            {link.label}
          </Link>
        ))}
        <div className="relative">
          <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen} className={`${navClass(false)} w-full justify-center px-1 text-xs`}>
            More
          </button>
          {moreOpen ? (
            <div className="absolute bottom-full right-0 mb-2 min-w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {overflowLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setMoreOpen(false)} aria-current={pathname === link.href ? 'page' : undefined} className={navClass(pathname === link.href)}>
                  {link.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </nav>
  )
}
