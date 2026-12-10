'use client'

import { useState } from 'react'
import { InlineSpinner } from '@/components/shared/loaders'
import { PasswordInput } from '@/components/shared/PasswordInput'

export default function SchoolAccountPage() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sessionBusy, setSessionBusy] = useState(false)

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    if (!window.confirm('Change your password and sign out on all devices?')) return

    setBusy(true)
    try {
      const response = await fetch('/api/school/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not change password.')
      window.location.replace('/school/login?reason=password_changed')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change password.')
    } finally {
      setBusy(false)
    }
  }

  async function signOutEverywhere() {
    if (!window.confirm('Sign out of this account on all devices?')) return
    setSessionBusy(true)
    setError('')
    try {
      const response = await fetch('/api/school/sessions/revoke', { method: 'POST' })
      const result = await response.json()
      if (result.signedOut) {
        window.location.replace('/school/login?reason=signed_out')
        return
      }
      throw new Error(result.error ?? 'Could not sign out on all devices.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out on all devices.')
    } finally {
      setSessionBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Account</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Update your password and manage active sessions.</p>
      </header>

      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Change password</h2>
        <form onSubmit={changePassword} className="mt-4 space-y-4">
          <PasswordInput id="current-password" label="Current password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          <PasswordInput id="new-password" label="New password" autoComplete="new-password" required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          <PasswordInput id="confirm-password" label="Confirm new password" autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          <p className="text-sm text-slate-600 dark:text-slate-300">Use at least 8 characters, including a letter and a number.</p>
          <div aria-live="polite">
            <InlineSpinner type="submit" loading={busy} label="Update password" loadingLabel="Updating..." className="bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" />
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Sign out everywhere</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Sessions end at midnight anyway; use this if you lost a device or shared a computer.</p>
        <div className="mt-4" aria-live="polite">
          <InlineSpinner type="button" loading={sessionBusy} label="Sign out of all devices" loadingLabel="Signing out..." onClick={() => void signOutEverywhere()} className="bg-red-700 text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500" />
        </div>
      </section>
    </main>
  )
}
