'use client'

import { FormEvent, useEffect, useState } from 'react'
import { InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'

interface Teacher { id: string; name: string; email: string; status: string | null; assignedClassCount: number }
interface PendingRequest { id: string; teacherId: string; name: string; email: string; createdAt: string }

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}

export default function SchoolTeachersPage() {
  const [tab, setTab] = useState<'teachers' | 'pending'>('teachers')
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [pending, setPending] = useState<PendingRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [email, setEmail] = useState('')

  async function load() {
    setLoading(true)
    try {
      const data = await requestJson('/api/school/teachers')
      setTeachers(data.teachers)
      setPending(data.pending)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load teachers')
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  async function linkTeacher(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson('/api/school/teachers/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      setEmail('')
      setDialogOpen(false)
      setNotice('Teacher linked.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to link teacher')
    } finally { setSaving(false) }
  }

  async function decide(teacherId: string, decision: 'approve' | 'reject') {
    if (decision === 'reject' && !window.confirm('Reject this teacher request?')) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson(`/api/school/teachers/${teacherId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      setNotice(decision === 'approve' ? 'Teacher approved.' : 'Teacher rejected.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update request')
    } finally { setSaving(false) }
  }

  async function removeTeacher(teacher: Teacher) {
    if (!window.confirm(`Remove ${teacher.name} from this school?`)) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson(`/api/school/teachers/${teacher.id}/remove`, { method: 'POST' })
      setNotice('Teacher removed.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to remove teacher')
    } finally { setSaving(false) }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Teachers</h1><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Link existing teacher accounts and review join requests.</p></div>
        <button type="button" onClick={() => setDialogOpen(true)} className="min-h-[44px] rounded-lg bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Link existing teacher</button>
      </header>
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-700" role="tablist" aria-label="Teacher views">
        <button type="button" role="tab" aria-selected={tab === 'teachers'} onClick={() => setTab('teachers')} className="min-h-[44px] px-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Teachers ({teachers.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'pending'} onClick={() => setTab('pending')} className="min-h-[44px] px-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Pending requests ({pending.length})</button>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
      {notice ? <p role="status" aria-live="polite" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">{notice}</p> : null}
      {loading ? <SkeletonBlock variant="card" count={3} /> : tab === 'teachers' ? (
        teachers.length ? <ul className="grid gap-3 sm:grid-cols-2">{teachers.map((teacher) => (
          <li key={teacher.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{teacher.name}</h2><p className="text-sm text-slate-600 dark:text-slate-300">{teacher.email}</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">{teacher.status}</span></div>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{teacher.assignedClassCount} assigned classes</p>
            <button type="button" disabled={saving} onClick={() => void removeTeacher(teacher)} className="mt-3 min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-medium text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60">Remove teacher</button>
          </li>
        ))}</ul> : <p className="rounded-xl border border-dashed p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">No teachers linked yet.</p>
      ) : pending.length ? <ul className="grid gap-3 sm:grid-cols-2">{pending.map((request) => (
        <li key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">{request.name}</h2><p className="text-sm text-slate-600 dark:text-slate-300">{request.email}</p>
          <div className="mt-4 flex gap-2">
            <InlineSpinner loading={saving} label="Approve" type="button" onClick={() => void decide(request.teacherId, 'approve')} className="rounded-lg bg-emerald-700 px-4 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" />
            <button type="button" disabled={saving} onClick={() => void decide(request.teacherId, 'reject')} className="min-h-[44px] rounded-lg border border-red-300 px-4 font-semibold text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60">Reject</button>
          </div>
        </li>
      ))}</ul> : <p className="rounded-xl border border-dashed p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">No pending teacher requests.</p>}

      {dialogOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="link-teacher-title">
          <form onSubmit={linkTeacher} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 id="link-teacher-title" className="text-lg font-semibold">Link existing teacher</h2>
            <div><label htmlFor="teacher-email" className="mb-1 block text-sm font-medium">Teacher email</label><input id="teacher-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setDialogOpen(false)} className="min-h-[44px] rounded-lg border px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Cancel</button><InlineSpinner loading={saving} label="Link teacher" loadingLabel="Linking…" type="submit" className="rounded-lg bg-blue-700 px-4 font-semibold text-white" /></div>
          </form>
        </div>
      ) : null}
    </div>
  )
}
