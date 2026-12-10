'use client'

import { useState } from 'react'
import Link from 'next/link'
import { InlineSpinner } from '@/components/shared/loaders'

export default function SchoolForgotPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/school/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!response.ok) throw new Error('Unable to process the request. Please try again.')
      setSent(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to process the request. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reset your password</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Enter your school administrator email address.</p>
        {sent ? (
          <p role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-800">If an account matches that email, password reset instructions will be sent.</p>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-5">
            <label htmlFor="forgot-email" className="block text-sm font-medium">Email address</label>
            <input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-4 py-2.5 dark:border-slate-600 dark:bg-slate-800" />
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            <div aria-live="polite">
              <InlineSpinner type="submit" loading={loading} label="Send reset link" loadingLabel="Sending" className="w-full bg-blue-700 text-white hover:bg-blue-800" />
            </div>
          </form>
        )}
        <Link href="/school/login" className="mt-5 inline-flex min-h-[44px] items-center text-sm font-medium text-blue-700 hover:underline">Back to sign in</Link>
      </section>
    </main>
  )
}
