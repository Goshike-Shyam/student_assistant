'use client'

import { useEffect, useState } from 'react'
import { InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'

interface OverrideRow {
  id: string
  userType: string
  userId: string
  mode: string
  reason: string
  expiresAt: string | null
  createdAt: string
  setBy: string | null
}

export default function SchoolOverridesPage() {
  const [rows, setRows] = useState<OverrideRow[]>([])
  const [userType, setUserType] = useState('student')
  const [userId, setUserId] = useState('')
  const [mode, setMode] = useState('ALLOW')
  const [reason, setReason] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function load() {
    setLoading(true)
    try {
      const response = await fetch('/api/admin/entitlement-overrides', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Failed to load overrides')
      setRows(data.overrides)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load overrides')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const response = await fetch('/api/admin/entitlement-overrides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userType, userId, mode, reason, expiresAt: expiresAt || null }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Failed to create override')
      setMessage('Override added.')
      setUserId('')
      setReason('')
      setExpiresAt('')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create override')
    } finally {
      setSaving(false)
    }
  }

  async function revoke(id: string) {
    if (!window.confirm('Revoke this entitlement override?')) return
    setError('')
    try {
      const response = await fetch(`/api/admin/entitlement-overrides?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Failed to revoke override')
      setMessage('Override revoked.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to revoke override')
    }
  }

  return (
    <div className="min-h-full bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-bold">Entitlement overrides</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Grant or deny access for an individual user.</p>
        {error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {message ? <p role="status" aria-live="polite" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p> : null}
        <form onSubmit={submit} className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
          <div><label htmlFor="override-type" className="mb-1.5 block text-sm font-medium">User type</label><select id="override-type" value={userType} onChange={(event) => setUserType(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"><option value="student">Student</option><option value="teacher">Teacher</option><option value="parent">Parent</option></select></div>
          <div><label htmlFor="override-user-id" className="mb-1.5 block text-sm font-medium">User ID</label><input id="override-user-id" required value={userId} onChange={(event) => setUserId(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          <div><label htmlFor="override-mode" className="mb-1.5 block text-sm font-medium">Action</label><select id="override-mode" value={mode} onChange={(event) => setMode(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"><option value="ALLOW">ALLOW</option><option value="DENY">DENY</option></select></div>
          <div><label htmlFor="override-expiry" className="mb-1.5 block text-sm font-medium">Expires at (optional)</label><input id="override-expiry" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          <div className="sm:col-span-2"><label htmlFor="override-reason" className="mb-1.5 block text-sm font-medium">Reason</label><textarea id="override-reason" required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          <div className="sm:col-span-2" aria-live="polite"><InlineSpinner type="submit" loading={saving} label="Add override" loadingLabel="Adding..." className="bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" /></div>
        </form>
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">Active overrides</h2>
          {loading ? <SkeletonBlock className="mt-4" variant="list" count={4} /> : rows.length === 0 ? <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">No active overrides.</p> : (
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div><p className="font-semibold">{row.mode} · {row.userType} · <span className="font-mono">{row.userId}</span></p><p className="mt-1 text-sm">{row.reason}</p><p className="mt-1 text-xs text-slate-500">Expires: {row.expiresAt ? new Date(row.expiresAt).toLocaleString() : 'Never'} · Set by {row.setBy ?? 'unknown'}</p></div>
              <button type="button" onClick={() => void revoke(row.id)} className="min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-medium text-red-800 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:border-red-900 dark:text-red-300">Revoke</button>
            </li>)}</ul>
          )}
        </section>
      </div>
    </div>
  )
}
