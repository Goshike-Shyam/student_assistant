'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { PasswordInput } from '@/components/shared/PasswordInput'
import { InlineSpinner } from '@/components/shared/loaders'

export default function SchoolResetPage() {
  const params = useParams<{ token: string }>()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password !== confirmation) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/school/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: params.token, password }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => ({}))
        throw new Error(result.error ?? 'This reset link is invalid or expired.')
      }
      window.location.replace('/school/login?reason=password_changed')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This reset link is invalid or expired.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Choose a new password</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Use at least 8 characters, including a letter and a number.</p>
        <form onSubmit={submit} className="mt-6 space-y-5">
          <PasswordInput id="new-password" label="New password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          <PasswordInput id="confirm-password" label="Confirm new password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          <div aria-live="polite">
            <InlineSpinner type="submit" loading={loading} label="Reset password" loadingLabel="Resetting" className="w-full bg-blue-700 text-white hover:bg-blue-800" />
          </div>
        </form>
      </section>
    </main>
  )
}
