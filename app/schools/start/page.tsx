import type { Metadata } from 'next'
import { SchoolSignupForm } from '@/components/schools/SchoolSignupForm'

export const metadata: Metadata = {
  title: 'Start a School Trial | Student Assistant',
  description: 'Register your school for a free Student Assistant trial.',
  robots: { index: false, follow: true },
}

export default function SchoolStartPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-8">
      <div className="mb-7">
        <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Free school trial</p>
        <h1 className="mt-2 text-3xl font-extrabold text-amber-950">Register your school</h1>
        <p className="mt-3 text-amber-900">Create a school administrator account to get started. No payment card is needed.</p>
      </div>
      <SchoolSignupForm />
    </main>
  )
}
