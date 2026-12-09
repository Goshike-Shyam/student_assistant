'use client'

import { FormEvent, useEffect, useState } from 'react'
import { InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'

interface Invite {
  id: string
  role: 'TEACHER' | 'STUDENT'
  label: string
  section: string | null
  expiresAt: string
  maxUses: number | null
  useCount: number
  status: string
}
interface Section { id: string; grade: string; label: string }
interface JoinSettings {
  schoolCode: string
  openStudentJoin: boolean
  openTeacherJoin: boolean
}

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}

export default function SchoolInvitesPage() {
  const [invites, setInvites] = useState<Invite[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [role, setRole] = useState<'TEACHER' | 'STUDENT'>('STUDENT')
  const [sectionId, setSectionId] = useState('')
  const [label, setLabel] = useState('')
  const [expiresInDays, setExpiresInDays] = useState('14')
  const [maxUses, setMaxUses] = useState('')
  const [oneTimeLink, setOneTimeLink] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [joinSettings, setJoinSettings] = useState<JoinSettings | null>(null)

  async function load() {
    setLoading(true)
    try {
      const [inviteData, sectionData, schoolData] = await Promise.all([
        requestJson('/api/school/invites'),
        requestJson('/api/school/sections'),
        requestJson('/api/school/me'),
      ])
      setInvites(inviteData)
      setSections(sectionData)
      setJoinSettings({
        schoolCode: schoolData.school.schoolCode,
        openStudentJoin: schoolData.school.openStudentJoin,
        openTeacherJoin: schoolData.school.openTeacherJoin,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load invites')
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  async function createInvite(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      const data = await requestJson('/api/school/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          ...(role === 'STUDENT' && sectionId ? { sectionId } : {}),
          label,
          expiresInDays: Number(expiresInDays),
          ...(maxUses ? { maxUses: Number(maxUses) } : {}),
        }),
      })
      setOneTimeLink(data.link)
      setLabel('')
      setMaxUses('')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create invite')
    } finally { setSaving(false) }
  }

  async function revoke(invite: Invite) {
    if (!window.confirm(`Revoke "${invite.label}"?`)) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson(`/api/school/invites/${invite.id}`, { method: 'DELETE' })
      setNotice('Invite revoked.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to revoke invite')
    } finally { setSaving(false) }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(oneTimeLink)
      setNotice('Invite link copied.')
    } catch (cause) {
      console.error('[SchoolInvitesPage] Clipboard copy failed:', cause)
      setError('Could not copy the invite link. Select and copy it manually.')
    }
  }

  async function updateJoinSetting(key: 'openStudentJoin' | 'openTeacherJoin', enabled: boolean) {
    const label = key === 'openStudentJoin' ? 'students' : 'teachers'
    if (!window.confirm(`${enabled ? 'Allow' : 'Stop allowing'} ${label} to join with the school code?`)) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson('/api/school/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: enabled }),
      })
      setJoinSettings((current) => current ? { ...current, [key]: enabled } : current)
      setNotice(`${label[0].toUpperCase()}${label.slice(1)} code joining ${enabled ? 'enabled' : 'disabled'}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update join settings')
    } finally { setSaving(false) }
  }

  async function copySchoolCode() {
    if (!joinSettings) return
    try {
      await navigator.clipboard.writeText(joinSettings.schoolCode)
      setNotice('School code copied.')
    } catch (cause) {
      console.error('[SchoolInvitesPage] School code copy failed:', cause)
      setError('Could not copy the school code. Select and copy it manually.')
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header><h1 className="text-2xl font-bold">Invites</h1><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Create single-use links or limit how many people can join.</p></header>
      {joinSettings ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="school-code-join-heading">
          <div>
            <h2 id="school-code-join-heading" className="font-semibold">Join with school code</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Code joining is off by default. Students join immediately; teachers must be approved by a school administrator.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="school-code-value" className="text-sm font-medium">School code</label>
            <input id="school-code-value" readOnly value={joinSettings.schoolCode} onFocus={(event) => event.currentTarget.select()} className="min-h-[44px] w-40 rounded-lg border px-3 font-mono uppercase dark:border-slate-600 dark:bg-slate-950" />
            <button type="button" onClick={() => void copySchoolCode()} className="min-h-[44px] rounded-lg border px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Copy code</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" role="switch" aria-checked={joinSettings.openStudentJoin} disabled={saving} onClick={() => void updateJoinSetting('openStudentJoin', !joinSettings.openStudentJoin)} className="flex min-h-[48px] items-center justify-between gap-3 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60">
              <span>Allow students to join with the school code</span><span aria-hidden="true">{joinSettings.openStudentJoin ? 'On' : 'Off'}</span>
            </button>
            <button type="button" role="switch" aria-checked={joinSettings.openTeacherJoin} disabled={saving} onClick={() => void updateJoinSetting('openTeacherJoin', !joinSettings.openTeacherJoin)} className="flex min-h-[48px] items-center justify-between gap-3 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60">
              <span>Allow teachers to request to join with the school code</span><span aria-hidden="true">{joinSettings.openTeacherJoin ? 'On' : 'Off'}</span>
            </button>
          </div>
        </section>
      ) : null}
      <form onSubmit={createInvite} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-5">
        <div><label htmlFor="invite-role" className="mb-1 block text-sm font-medium">Role</label><select id="invite-role" value={role} onChange={(event) => { setRole(event.target.value as 'TEACHER' | 'STUDENT'); setSectionId('') }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950"><option value="STUDENT">Student</option><option value="TEACHER">Teacher</option></select></div>
        <div><label htmlFor="invite-section" className="mb-1 block text-sm font-medium">Section (students)</label><select id="invite-section" value={sectionId} disabled={role !== 'STUDENT'} onChange={(event) => setSectionId(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-950"><option value="">No section</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}</select></div>
        <div><label htmlFor="invite-label" className="mb-1 block text-sm font-medium">Label</label><input id="invite-label" required maxLength={100} value={label} onChange={(event) => setLabel(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
        <div><label htmlFor="invite-expiry" className="mb-1 block text-sm font-medium">Expires in days (1–60)</label><input id="invite-expiry" type="number" min={1} max={60} required value={expiresInDays} onChange={(event) => setExpiresInDays(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
        <div><label htmlFor="invite-uses" className="mb-1 block text-sm font-medium">Maximum uses (optional)</label><input id="invite-uses" type="number" min={1} value={maxUses} onChange={(event) => setMaxUses(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
        <InlineSpinner loading={saving} label="Create invite" loadingLabel="Creating…" type="submit" className="rounded-lg bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:col-span-2 lg:col-span-5" />
      </form>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
      {notice ? <p role="status" aria-live="polite" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">{notice}</p> : null}
      {loading ? <SkeletonBlock variant="card" count={3} /> : invites.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {invites.map((invite) => (
            <li key={invite.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3"><h2 className="font-semibold">{invite.label}</h2><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800">{invite.status}</span></div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><div><dt className="text-slate-500">Role</dt><dd>{invite.role}</dd></div><div><dt className="text-slate-500">Section</dt><dd>{invite.section ?? '—'}</dd></div><div><dt className="text-slate-500">Expires</dt><dd>{new Date(invite.expiresAt).toLocaleDateString()}</dd></div><div><dt className="text-slate-500">Uses</dt><dd>{invite.useCount} / {invite.maxUses ?? 'unlimited'}</dd></div></dl>
              {invite.status === 'ACTIVE' ? <button type="button" disabled={saving} onClick={() => void revoke(invite)} className="mt-4 min-h-[44px] rounded-lg border border-red-300 px-4 text-sm text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60">Revoke invite</button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-dashed p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">No invites created yet.</p>}

      {oneTimeLink ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="invite-link-title">
        <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <h2 id="invite-link-title" className="text-lg font-semibold">Invite link</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">This link is shown once. Copy it now; only its hash is stored.</p>
          <input readOnly aria-label="One-time invite link" value={oneTimeLink} onFocus={(event) => event.currentTarget.select()} className="min-h-[44px] w-full rounded-lg border px-3 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setOneTimeLink('')} className="min-h-[44px] rounded-lg border px-4">Close</button><button type="button" onClick={() => void copyLink()} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-semibold text-white">Copy link</button></div>
        </div>
      </div> : null}
    </div>
  )
}
