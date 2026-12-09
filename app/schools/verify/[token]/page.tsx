import type { Metadata } from 'next'
import { SchoolVerifyButton } from '@/components/schools/SchoolVerifyButton'

export const metadata: Metadata = {
  title: 'Confirm Your School | Student Assistant',
  robots: { index: false, follow: false },
}

export default async function SchoolVerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-8">
      <div className="rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm sm:p-12">
        <h1 className="text-3xl font-extrabold text-amber-950">Confirm your school</h1>
        <p className="mt-4 text-amber-900">Select the button below to confirm your school registration and create your administrator account.</p>
        <SchoolVerifyButton token={token} />
      </div>
    </main>
  )
}
