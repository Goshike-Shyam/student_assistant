'use client'

import { useState } from 'react'
import Link from 'next/link'

export function SchoolVerifyButton({ token }: { token: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function verify() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/schools/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const result = await response.json()
      if (!response.ok || typeof result.redirect !== 'string') {
        setError(result.message ?? 'This confirmation link is invalid or has expired.')
        return
      }
      window.location.replace(result.redirect)
    } catch {
      setError('Unable to confirm this link right now. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mt-7">
      <button type="button" onClick={() => void verify()} disabled={loading} className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-amber-700 px-6 font-semibold text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900 focus-visible:ring-offset-2 disabled:opacity-60">
        {loading ? 'Confirming...' : 'Confirm school'}
      </button>
      {error ? <div className="mt-5" role="alert"><p className="text-sm text-red-700">{error}</p><Link href="/schools/start" className="mt-2 inline-flex min-h-[44px] items-center font-semibold text-amber-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Start again</Link></div> : null}
    </div>
  )
}
