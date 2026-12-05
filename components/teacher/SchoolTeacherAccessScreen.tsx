'use client'

import { useState } from 'react'

export function SchoolTeacherAccessScreen({
  schoolName,
  rejected = false,
}: {
  schoolName: string
  rejected?: boolean
}) {
  const [loading, setLoading] = useState(false)

  async function signOut() {
    setLoading(true)
    await fetch('/api/teacher/auth/logout', { method: 'POST' }).catch((error: unknown) => {
      console.error('[SchoolTeacherAccessScreen] Sign out failed:', error)
    })
    window.location.replace('/teacher/login')
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
        {rejected ? 'Your request to join was not approved' : `Your request to join ${schoolName} is awaiting approval`}
      </h1>
      {rejected ? <p className="mt-3 text-slate-600 dark:text-slate-300">Contact the school administrator for more information.</p> : null}
      <button
        type="button"
        onClick={signOut}
        disabled={loading}
        className="mt-6 min-h-[44px] rounded-lg border border-slate-300 px-5 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:border-slate-600"
      >
        {loading ? 'Signing out…' : 'Sign out'}
      </button>
    </main>
  )
}
