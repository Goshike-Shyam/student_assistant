import type { Metadata } from 'next'
import Link from 'next/link'
import { SIGNUP_LINK_HOURS } from '@/lib/school-config'

export const metadata: Metadata = {
  title: 'Check Your Email | Student Assistant',
  robots: { index: false, follow: false },
}

export default function SchoolSignupSentPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-8">
      <div className="rounded-3xl border border-amber-200 bg-white p-8 shadow-sm sm:p-12">
        <p aria-hidden="true" className="text-4xl">✉</p>
        <h1 className="mt-4 text-3xl font-extrabold text-amber-950">Check your email</h1>
        <p className="mt-4 text-lg leading-relaxed text-amber-900">If this email can be used, we have sent a confirmation link. It expires in {SIGNUP_LINK_HOURS} hours.</p>
        <p className="mt-3 text-sm text-amber-800">If it doesn’t arrive soon, check your spam or junk folder.</p>
        <Link href="/schools" className="mt-7 inline-flex min-h-[44px] items-center rounded-lg px-4 font-semibold text-amber-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Back to For Schools</Link>
      </div>
    </main>
  )
}
