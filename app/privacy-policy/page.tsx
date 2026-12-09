import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Privacy Policy | Student Assistant',
  description: 'Privacy information for Student Assistant.',
}

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
      <article className="rounded-2xl border border-amber-200 bg-white p-8">
        <h1 className="text-3xl font-bold text-amber-950">Privacy Policy</h1>
        <p className="mt-4 leading-relaxed text-amber-900">Privacy policy content is pending review and approval. Please contact Student Assistant for current privacy information before registering or using the service.</p>
        <Link href="/schools" className="mt-6 inline-flex min-h-[44px] items-center font-semibold text-amber-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Back to For Schools</Link>
      </article>
    </main>
  )
}
