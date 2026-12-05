'use client'

import { useState } from 'react'

export function SchoolSignOutButton() {
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function signOut() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/school/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Sign out failed')
      window.location.replace('/school/login')
    } catch {
      setError('Unable to sign out. Please try again.')
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={loading}
        className="min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {loading ? 'Signing out…' : 'Sign out'}
      </button>
      {error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null}
    </div>
  )
}
