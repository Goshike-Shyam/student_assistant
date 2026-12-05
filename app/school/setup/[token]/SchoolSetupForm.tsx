'use client'

import { useState } from 'react'
import { InlineSpinner } from '@/components/shared/loaders'
import { PasswordInput } from '@/components/shared/PasswordInput'

export function SchoolSetupForm({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Use at least 8 characters, including a letter and a number.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/school/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error ?? 'This setup link is invalid or expired.')
        return
      }
      setComplete(true)
    } catch {
      setError('Unable to complete setup. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-64px)] max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        {complete ? (
          <>
            <h1 className="text-2xl font-bold">Account ready</h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Your password is set. You can now sign in.</p>
            <a className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-blue-700 px-5 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" href="/school/login">
              Go to sign in
            </a>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Set your school admin password</h1>
            <form className="mt-6 space-y-5" onSubmit={submit}>
              <PasswordInput
                id="new-password"
                label="Password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <PasswordInput
                id="confirm-password"
                label="Confirm password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              <p className="text-xs text-slate-600 dark:text-slate-300">Use at least 8 characters, including a letter and a number.</p>
              {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
              <div aria-live="polite">
                <InlineSpinner
                  type="submit"
                  loading={loading}
                  label="Set password"
                  loadingLabel="Setting password..."
                  className="w-full bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
              </div>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
