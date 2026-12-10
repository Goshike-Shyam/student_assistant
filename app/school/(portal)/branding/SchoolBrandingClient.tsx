'use client'

import { useEffect, useState } from 'react'
import { InlineSpinner } from '@/components/shared/loaders'
import { SchoolBadge } from '@/components/school/SchoolBadge'

export function SchoolBrandingClient({
  schoolName,
  initialLogoUrl,
  schoolCode,
  initialLoginBrandingEnabled,
}: {
  schoolName: string
  initialLogoUrl: string | null
  schoolCode: string
  initialLoginBrandingEnabled: boolean
}) {
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl)
  const [loginBrandingEnabled, setLoginBrandingEnabled] = useState(initialLoginBrandingEnabled)
  const [appUrl, setAppUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => setAppUrl(window.location.origin), [])

  async function toggleLoginBranding(enabled: boolean) {
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/school/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginBrandingEnabled: enabled }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not update login branding.')
      setLoginBrandingEnabled(enabled)
      setStatus(enabled ? 'School branding is enabled on student sign-in.' : 'School branding is disabled on student sign-in.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update login branding.')
    } finally {
      setLoading(false)
    }
  }

  async function copySignInLink() {
    try {
      await navigator.clipboard.writeText(`${appUrl}/login?school=${schoolCode}`)
      setStatus('Student sign-in link copied.')
    } catch {
      setError('Could not copy the sign-in link. Select and copy the link manually.')
    }
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setError('Choose a PNG, JPG, or WebP image first.')
      return
    }
    if (file.size > 512 * 1024) {
      setError('Logo must be no larger than 512 KB.')
      return
    }
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const body = new FormData()
      body.set('file', file)
      const response = await fetch('/api/school/logo', { method: 'POST', body })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Logo upload failed.')
      setLogoUrl(result.logoUrl)
      setFile(null)
      setStatus('School logo updated.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Logo upload failed.')
    } finally {
      setLoading(false)
    }
  }

  async function removeLogo() {
    if (!window.confirm('Remove the current school logo?')) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/school/logo', { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Logo removal failed.')
      setLogoUrl(null)
      setFile(null)
      setStatus('School logo removed.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Logo removal failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header><p className="text-sm font-medium text-amber-700 dark:text-amber-300">School identity</p><h1 className="mt-1 text-2xl font-bold sm:text-3xl">Branding</h1></header>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800 dark:bg-red-950/40 dark:text-red-100">{error}</p> : null}
      <p aria-live="polite" className="min-h-6 text-sm text-emerald-800 dark:text-emerald-200">{status}</p>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Current logo</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex min-h-32 items-center justify-center rounded-xl bg-white p-5 text-slate-900 shadow-inner">
            <SchoolBadge name={schoolName} logoUrl={logoUrl} size={88} />
          </div>
          <div className="flex min-h-32 items-center justify-center rounded-xl bg-slate-900 p-5 text-white shadow-inner">
            <SchoolBadge name={schoolName} logoUrl={logoUrl} size={88} />
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">The preview keeps the logo contained in a fixed square and does not crop or filter it.</p>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="student-login-branding">
        <h2 id="student-login-branding" className="text-lg font-semibold">Student sign-in branding</h2>
        <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={loginBrandingEnabled}
            disabled={loading}
            onChange={(event) => void toggleLoginBranding(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
          />
          Show my school&apos;s name and logo on the student sign-in page
        </label>
        <label htmlFor="student-signin-link" className="mt-4 block text-sm font-medium">Student sign-in link</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="student-signin-link"
            readOnly
            value={appUrl ? `${appUrl}/login?school=${schoolCode}` : ''}
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <button type="button" onClick={() => void copySignInLink()} disabled={!appUrl} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50">Copy link</button>
        </div>
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800" aria-label="Student login live preview">
          <div className="flex items-center gap-3">
            <SchoolBadge name={schoolName} logoUrl={logoUrl} size={44} />
            <div>
              <p className="text-sm font-semibold">Sign in to {schoolName}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">School code {schoolCode}</p>
            </div>
          </div>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Upload or replace</h2>
        <form onSubmit={upload} className="mt-4 space-y-4">
          <div>
            <label htmlFor="school-logo" className="block text-sm font-medium">School logo file</label>
            <input id="school-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-2 block min-h-[44px] w-full rounded-lg border border-slate-300 p-2 file:mr-3 file:min-h-[36px] file:rounded-md file:border-0 file:bg-slate-100 file:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:file:bg-slate-800" />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">PNG, JPG, or WebP only; maximum 512 KB. Transparent PNG is recommended. SVG files are not accepted.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <InlineSpinner loading={loading} label="Upload logo" loadingLabel="Uploading" type="submit" className="rounded-lg bg-amber-600 text-white hover:bg-amber-700" />
            {logoUrl ? <button type="button" disabled={loading} onClick={() => void removeLogo()} className="min-h-[44px] rounded-lg border border-red-300 px-4 font-semibold text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60 dark:border-red-900 dark:text-red-300">Remove logo</button> : null}
          </div>
        </form>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Header preview</h2>
        <div className="mt-3 flex min-h-16 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
          <span className="font-semibold">Student Assistant</span><span aria-hidden="true" className="h-8 border-l border-slate-300 dark:border-slate-600" /><SchoolBadge name={schoolName} logoUrl={logoUrl} size={36} /><span className="truncate font-medium">{schoolName}</span>
        </div>
        <h3 className="mt-5 text-sm font-semibold">Where the logo appears</h3>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-600 dark:text-slate-300">
          <li>School portal header and dashboard</li><li>Student and teacher headers</li><li>School join pages</li><li>Printable school reports</li>
        </ul>
      </section>
    </div>
  )
}
