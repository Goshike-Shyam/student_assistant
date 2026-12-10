'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { InlineSpinner } from '@/components/shared/loaders'
import { PasswordInput } from '@/components/shared/PasswordInput'

export function SchoolLoginForm() {
  const searchParams = useSearchParams()
  const reason = searchParams.get('reason')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(
    searchParams.get('reason') === 'suspended' ? 'This school account is suspended. Contact support.' : '',
  )
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/school/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error ?? 'Unable to sign in.')
        return
      }
      window.location.replace('/school/dashboard')
    } catch {
      setError('Unable to sign in. Please check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-64px)] max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">School administrator sign in</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Sign in to manage your school account.</p>
        {reason === 'signed_out' || reason === 'password_changed' ? (
          <p role="status" className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
            {reason === 'signed_out'
              ? 'You were signed out on all devices. Please sign in again.'
              : 'Your password was updated. Please sign in again.'}
          </p>
        ) : null}
        <form className="mt-6 space-y-5" onSubmit={submit}>
          <div>
            <label htmlFor="school-email" className="mb-1.5 block text-sm font-medium">Email address</label>
            <input
              id="school-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
            />
          </div>
          <PasswordInput
            id="school-password"
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          <div aria-live="polite">
            <InlineSpinner
              type="submit"
              loading={loading}
              label="Sign in"
              loadingLabel="Signing in..."
              className="w-full bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
          </div>
          <Link href="/school/forgot" className="inline-flex min-h-[44px] items-center text-sm font-medium text-blue-700 hover:underline">
            Forgot password?
          </Link>
        </form>
      </section>
    </main>
  )
}
