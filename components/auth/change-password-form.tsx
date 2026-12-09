'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { InlineSpinner } from '@/components/shared/loaders'
import { PasswordInput } from '@/components/shared/PasswordInput'

export function ChangePasswordForm() {
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch('/api/student/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data = await response.json() as { error?: string }
      if (!response.ok) throw new Error(data.error ?? 'Unable to change password.')
      router.replace('/dashboard')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4 py-10">
      <section className="w-full space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-8">
        <header>
          <h1 className="text-2xl font-bold">Change your password</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Your school gave you a temporary password. Choose a new password to continue.</p>
        </header>
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p> : null}
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <PasswordInput id="current-password" label="Current password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          <PasswordInput id="new-password" label="New password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          <PasswordInput id="confirm-password" label="Confirm new password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          <InlineSpinner type="submit" loading={saving} disabled={saving} label="Update password" loadingLabel="Updating…" className="min-h-[44px] w-full rounded-xl bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60" />
        </form>
      </section>
    </main>
  )
}
