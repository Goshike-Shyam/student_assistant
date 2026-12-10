'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'
import { DEFAULT_TRIAL_SEAT_CAP } from '@/lib/school-config'

interface AdminItem {
  id: string
  name: string
  email: string
  passwordSetAt: string | null
  createdAt: string
}

interface SchoolDetailsData {
  id: string
  name: string
  schoolCode: string
  boards: string
  city: string | null
  status: string
  logoUrl: string | null
  licence: {
    plan: string
    maxStudents: number
    startsAt: string
    endsAt: string | null
    trialEndsAt: string | null
    invoiceRef: string | null
  } | null
  admins: AdminItem[]
  effectiveStatus: { status: string; expiredByDate: boolean }
}

function dateValue(value: string | null | undefined): string {
  return value ? new Date(value).toISOString().slice(0, 10) : ''
}

export function SchoolDetails({ schoolId }: { schoolId: string }) {
  const [school, setSchool] = useState<SchoolDetailsData | null>(null)
  const [counts, setCounts] = useState<{ students: number; teachers: number }>({ students: 0, teachers: 0 })
  const [auditEntries, setAuditEntries] = useState<Array<{ id: string; actorType: string; actorId: string | null; action: string; target: string | null; createdAt: string; meta: unknown }>>([])
  const [name, setName] = useState('')
  const [boards, setBoards] = useState('')
  const [city, setCity] = useState('')
  const [status, setStatus] = useState('TRIAL')
  const [plan, setPlan] = useState('TRIAL')
  const [maxStudents, setMaxStudents] = useState(String(DEFAULT_TRIAL_SEAT_CAP))
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [trialEndsAt, setTrialEndsAt] = useState('')
  const [invoiceRef, setInvoiceRef] = useState('')
  const [setupLink, setSetupLink] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [renewSeatCap, setRenewSeatCap] = useState('')
  const [revokeAdminId, setRevokeAdminId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    try {
      const response = await fetch(`/api/admin/schools/${schoolId}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Failed to load school')
      setSchool(data.school)
      setCounts(data.counts)
      setAuditEntries(data.auditEntries)
      setName(data.school.name)
      setBoards(data.school.boards)
      setCity(data.school.city ?? '')
      setStatus(data.school.status)
      setPlan(data.school.licence?.plan ?? 'TRIAL')
      setMaxStudents(String(data.school.licence?.maxStudents ?? DEFAULT_TRIAL_SEAT_CAP))
      setStartsAt(dateValue(data.school.licence?.startsAt))
      setEndsAt(dateValue(data.school.licence?.endsAt))
      setTrialEndsAt(dateValue(data.school.licence?.trialEndsAt))
      setInvoiceRef(data.school.licence?.invoiceRef ?? '')
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load school')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [schoolId])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const response = await fetch(`/api/admin/schools/${schoolId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, boards, city, status,
          licence: {
            plan,
            maxStudents: Number(maxStudents),
            startsAt,
            endsAt: endsAt || null,
            trialEndsAt: trialEndsAt || null,
            invoiceRef: invoiceRef || null,
          },
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Failed to save school')
      setMessage('School details saved.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to save school')
    } finally {
      setSaving(false)
    }
  }

  async function regenerateCode() {
    if (!window.confirm('Regenerate the school code? The current code will stop working.')) return
    setError('')
    try {
      const response = await fetch(`/api/admin/schools/${schoolId}/code`, { method: 'POST' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Could not regenerate school code')
      setSchool((current) => current ? { ...current, schoolCode: data.schoolCode } : current)
      setMessage(`New school code: ${data.schoolCode}`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not regenerate school code')
    }
  }

  async function newSetupLink(adminId: string) {
    setError('')
    setSetupLink('')
    try {
      const response = await fetch(`/api/admin/schools/${schoolId}/admin-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Could not generate setup link')
      setSetupLink(`${window.location.origin}${data.setupLink}`)
      setMessage('New setup link generated. It invalidates the previous link and is shown only once.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate setup link')
    }
  }

  async function copySetupLink() {
    try {
      await navigator.clipboard.writeText(setupLink)
      setMessage('Setup link copied. Send it to the school admin.')
    } catch {
      setError('Could not copy the setup link. Select and copy it manually.')
    }
  }

  async function renewLicence() {
    if (!window.confirm('Renew this school licence for 12 months?')) return
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const response = await fetch(`/api/admin/schools/${schoolId}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(renewSeatCap ? { maxStudents: Number(renewSeatCap) } : {}),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not renew school licence.')
      setRenewSeatCap('')
      setMessage(`Licence renewed through ${dateValue(result.endsAt)}.`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not renew school licence.')
    } finally {
      setSaving(false)
    }
  }

  async function revokeAdminSessions(admin: AdminItem) {
    const reason = window.prompt(`Why are you signing out ${admin.name} everywhere?`)
    if (reason === null) return
    if (!reason.trim() || reason.trim().length > 200) {
      setError('Enter a reason of 1 to 200 characters.')
      return
    }
    if (!window.confirm(`Sign out ${admin.name} on all devices?`)) return
    setError('')
    setMessage('')
    setRevokeAdminId(admin.id)
    try {
      const response = await fetch(`/api/admin/accounts/school_admin/${encodeURIComponent(admin.id)}/revoke-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not revoke sessions.')
      setMessage(`${admin.name} has been signed out on all devices.`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke sessions.')
    } finally {
      setRevokeAdminId(null)
    }
  }

  if (loading && !school) return <div className="p-6"><SkeletonBlock variant="card" count={3} /></div>
  if (!school) return <p role="alert" className="m-6 text-red-700">{error || 'School not found'}</p>

  return (
    <div className="min-h-full bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/schools" className="inline-flex min-h-[44px] items-center text-sm font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-cyan-300">← Schools</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div><h1 className="text-2xl font-bold">{school.name}</h1><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">School profile and licence</p></div>
          <Link href="/admin/schools/overrides" className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">Entitlement overrides</Link>
        </div>
        {error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {message ? <p role="status" aria-live="polite" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p> : null}

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Students</p><p className="mt-1 text-2xl font-bold">{counts.students}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Teachers</p><p className="mt-1 text-2xl font-bold">{counts.teachers}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Effective status</p><p className="mt-1 text-2xl font-bold">{school.effectiveStatus.status}{school.effectiveStatus.expiredByDate ? ' · date' : ''}</p></div>
        </section>

        <form onSubmit={save} className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">Profile and licence</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="edit-school-name" className="mb-1.5 block text-sm font-medium">School name</label><input id="edit-school-name" required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            <div><label htmlFor="edit-city" className="mb-1.5 block text-sm font-medium">City</label><input id="edit-city" maxLength={100} value={city} onChange={(event) => setCity(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="edit-boards" className="mb-1.5 block text-sm font-medium">Boards (comma-separated)</label><input id="edit-boards" value={boards} onChange={(event) => setBoards(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            <div><label htmlFor="edit-status" className="mb-1.5 block text-sm font-medium">School status</label><select id="edit-status" value={status} onChange={(event) => setStatus(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"><option>TRIAL</option><option>ACTIVE</option><option>EXPIRED</option><option>SUSPENDED</option></select></div>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <p className="mb-4 text-sm font-semibold">School code: <span className="font-mono">{school.schoolCode}</span></p>
            <button type="button" onClick={() => void regenerateCode()} className="min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-medium text-red-800 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:border-red-900 dark:text-red-300">Regenerate code</button>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="edit-plan" className="mb-1.5 block text-sm font-medium">Plan</label><select id="edit-plan" value={plan} onChange={(event) => setPlan(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"><option value="TRIAL">TRIAL</option><option value="LICENCE">LICENCE</option></select></div>
            <div><label htmlFor="edit-max" className="mb-1.5 block text-sm font-medium">Maximum students</label><input id="edit-max" type="number" min={1} required value={maxStudents} onChange={(event) => setMaxStudents(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <div><label htmlFor="edit-start" className="mb-1.5 block text-sm font-medium">Starts at</label><input id="edit-start" type="date" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            <div><label htmlFor="edit-trial-end" className="mb-1.5 block text-sm font-medium">Trial ends</label><input id="edit-trial-end" type="date" value={trialEndsAt} onChange={(event) => setTrialEndsAt(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            <div><label htmlFor="edit-licence-end" className="mb-1.5 block text-sm font-medium">Licence ends</label><input id="edit-licence-end" type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          </div>
          <div><label htmlFor="edit-invoice" className="mb-1.5 block text-sm font-medium">Invoice reference</label><input id="edit-invoice" maxLength={100} value={invoiceRef} onChange={(event) => setInvoiceRef(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          <div aria-live="polite"><InlineSpinner type="submit" loading={saving} label="Save changes" loadingLabel="Saving..." className="bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" /></div>
        </form>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">Renew licence</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Renew for 12 months from the later of today or the current licence end date.</p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="renew-seat-cap" className="mb-1 block text-sm font-medium">New maximum students (optional)</label>
              <input id="renew-seat-cap" type="number" min={1} value={renewSeatCap} onChange={(event) => setRenewSeatCap(event.target.value)} placeholder={String(school.licence?.maxStudents ?? DEFAULT_TRIAL_SEAT_CAP)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <button type="button" disabled={saving} onClick={() => void renewLicence()} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50">Renew licence</button>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">School admins</h2>
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {school.admins.map((admin) => <li key={admin.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div><p className="font-medium">{admin.name}</p><p className="text-sm text-slate-600 dark:text-slate-300">{admin.email}</p><p className="text-xs text-slate-500">{admin.passwordSetAt ? 'Password set' : 'Setup pending'}</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void newSetupLink(admin.id)} className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">Email setup link</button>
                <button type="button" disabled={revokeAdminId !== null} onClick={() => void revokeAdminSessions(admin)} aria-label={`Sign out ${admin.name} everywhere`} className="min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
                  {revokeAdminId === admin.id ? 'Signing out...' : 'Sign out everywhere'}
                </button>
              </div>
            </li>)}
          </ul>
          {setupLink ? <div className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30"><p className="text-sm font-semibold">Send this new setup link to the school admin. The previous link is invalid.</p><div className="flex flex-wrap gap-2"><input aria-label="One-time setup link" readOnly value={setupLink} className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-blue-200 bg-white px-3 text-sm dark:bg-slate-900" /><button type="button" onClick={() => void copySetupLink()} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Copy</button></div></div> : null}
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">Recent audit history</h2>
          {auditEntries.length ? <ol className="mt-4 space-y-3">{auditEntries.map((entry) => <li key={entry.id} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50"><p className="font-medium">{entry.action} <span className="font-normal text-slate-500">· {entry.actorType}</span></p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{entry.target ?? '—'} · {new Date(entry.createdAt).toLocaleString()}</p></li>)}</ol> : <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No audit entries yet.</p>}
        </section>
      </div>
    </div>
  )
}
