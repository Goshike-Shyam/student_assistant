import Link from 'next/link'
import { AppLogo } from '@/components/ui/app-logo'

export default function SchoolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#fffaf2] font-sans text-amber-950 [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
      <header className="border-b border-amber-200 bg-white/90">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" className="flex min-h-[44px] items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">
            <AppLogo size={36} className="rounded-xl" />
            <span className="font-bold text-amber-950">Student Assistant</span>
          </Link>
          <nav aria-label="School pages" className="hidden items-center gap-6 text-sm font-medium sm:flex">
            <Link href="/schools" className="min-h-[44px] inline-flex items-center text-amber-900 hover:text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">For schools</Link>
            <Link href="/school/login" className="min-h-[44px] inline-flex items-center text-amber-900 hover:text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">School sign in</Link>
            <Link href="/" className="min-h-[44px] inline-flex items-center text-amber-900 hover:text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Home</Link>
          </nav>
          <details className="relative sm:hidden">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center rounded-lg border border-amber-300 px-4 text-sm font-semibold text-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">
              Menu
            </summary>
            <nav aria-label="School pages" className="absolute right-0 z-30 mt-2 grid min-w-48 rounded-xl border border-amber-200 bg-white p-2 shadow-lg">
              <Link href="/schools" className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">For schools</Link>
              <Link href="/school/login" className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">School sign in</Link>
              <Link href="/" className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Home</Link>
            </nav>
          </details>
        </div>
      </header>
      {children}
      <footer className="border-t border-amber-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Student Assistant · Learning for every school community</p>
          <nav aria-label="Legal and contact" className="flex flex-wrap gap-5">
            <Link href="/privacy-policy" className="min-h-[44px] inline-flex items-center hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Privacy</Link>
            <Link href="/terms-of-use" className="min-h-[44px] inline-flex items-center hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Terms</Link>
            <Link href="/schools#contact" className="min-h-[44px] inline-flex items-center hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Contact</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
