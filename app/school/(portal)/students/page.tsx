'use client'

import { FormEvent, useEffect, useState } from 'react'
import { InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'

interface Student {
  id: string
  name: string
  admissionNo: string | null
  grade: number | null
  section: { id: string; label: string } | null
  status: string
}
interface Section { id: string; grade: string; label: string; academicYear?: { status: string } }
interface LinkRequest {
  id: string
  type: string
  name: string
  email: string
  admissionNo: string | null
  sectionId: string | null
  hasPaidPlan: boolean
  status: string
  requestedAt: string
}

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}

export default function SchoolStudentsPage() {
  const [students, setStudents] = useState<Student[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [query, setQuery] = useState('')
  const [grade, setGrade] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<Student | null>(null)
  const [editName, setEditName] = useState('')
  const [editAdmissionNo, setEditAdmissionNo] = useState('')
  const [editSectionId, setEditSectionId] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [activeTab, setActiveTab] = useState<'students' | 'links'>('students')
  const [linkRequests, setLinkRequests] = useState<LinkRequest[]>([])
  const [linkSectionIds, setLinkSectionIds] = useState<Record<string, string>>({})

  async function loadStudents() {
    setLoading(true); setError('')
    const params = new URLSearchParams({ page: String(page) })
    if (query.trim()) params.set('q', query.trim())
    if (grade) params.set('grade', grade)
    if (sectionId) params.set('sectionId', sectionId)
    try {
      const data = await requestJson(`/api/school/students?${params}`)
      setStudents(data.students)
      setTotalPages(data.totalPages)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load students')
    } finally { setLoading(false) }
  }

  async function loadLinkRequests() {
    try {
      const rows = await requestJson('/api/school/link-requests')
      setLinkRequests(rows)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load link requests')
    }
  }

  useEffect(() => {
    void requestJson('/api/school/sections')
      .then(setSections)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to load sections'))
  }, [])
  useEffect(() => { void loadStudents() }, [query, grade, sectionId, page])
  useEffect(() => { void loadLinkRequests() }, [])

  async function decideLinkRequest(row: LinkRequest, approve: boolean) {
    const section = linkSectionIds[row.id] ?? row.sectionId ?? ''
    if (approve && row.type === 'student' && !section) {
      setError('Choose an active-year section before approving this student.')
      return
    }
    if (!approve && !window.confirm(`Reject ${row.name}'s school link request?`)) return
    setSaving(true); setError(''); setNotice('')
    try {
      const result = await requestJson(`/api/school/link-requests/${row.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approve,
          ...(approve && row.type === 'student' ? { sectionId: section } : {}),
        }),
      })
      setNotice(result.pending ? result.message : approve ? 'Link request approved.' : 'Link request rejected.')
      await loadLinkRequests()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to decide this request')
    } finally { setSaving(false) }
  }

  function startEdit(student: Student) {
    setEditing(student)
    setEditName(student.name)
    setEditAdmissionNo(student.admissionNo ?? '')
    setEditSectionId(student.section?.id ?? '')
    setError('')
  }

  async function saveStudent(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson(`/api/school/students/${editing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName, admissionNo: editAdmissionNo || null, sectionId: editSectionId || null }),
      })
      setEditing(null)
      setNotice('Student updated.')
      await loadStudents()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update student')
    } finally { setSaving(false) }
  }

  async function resetPassword(student: Student) {
    setSaving(true); setError(''); setTemporaryPassword('')
    try {
      const data = await requestJson(`/api/school/students/${student.id}/reset-password`, { method: 'POST' })
      setTemporaryPassword(data.temporaryPassword)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reset password')
    } finally { setSaving(false) }
  }

  async function removeStudent(student: Student) {
    if (!window.confirm(`Remove ${student.name} from this school? Their account and history will remain.`)) return
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson(`/api/school/students/${student.id}`, { method: 'DELETE' })
      setNotice('Student removed from the school.')
      await loadStudents()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to remove student')
    } finally { setSaving(false) }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(temporaryPassword)
      setNotice('Temporary password copied.')
    } catch (cause) {
      console.error('[SchoolStudentsPage] Clipboard copy failed:', cause)
      setError('Could not copy the password. Select and copy it manually.')
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header><h1 className="text-2xl font-bold">Students</h1><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Search, update, and manage school student accounts.</p></header>
      <div role="tablist" aria-label="Student management" className="flex flex-wrap gap-2">
        <button type="button" role="tab" aria-selected={activeTab === 'students'} onClick={() => setActiveTab('students')} className="min-h-[44px] rounded-lg border px-4 font-medium">Students</button>
        <button type="button" role="tab" aria-selected={activeTab === 'links'} onClick={() => setActiveTab('links')} className="min-h-[44px] rounded-lg border px-4 font-medium">Link requests ({linkRequests.length})</button>
      </div>
      {activeTab === 'students' ? <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="student-search" className="mb-1 block text-sm font-medium">Search students</label><input id="student-search" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Name or admission number" className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
        <div><label htmlFor="student-grade-filter" className="mb-1 block text-sm font-medium">Filter by grade</label><select id="student-grade-filter" value={grade} onChange={(event) => { setGrade(event.target.value); setPage(1) }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950"><option value="">All grades</option>{Array.from({ length: 12 }, (_, index) => String(index + 1)).map((value) => <option key={value} value={value}>Grade {value}</option>)}</select></div>
        <div><label htmlFor="student-section-filter" className="mb-1 block text-sm font-medium">Filter by section</label><select id="student-section-filter" value={sectionId} onChange={(event) => { setSectionId(event.target.value); setPage(1) }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950"><option value="">All sections</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}</select></div>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
      {notice ? <p role="status" aria-live="polite" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">{notice}</p> : null}
      {loading ? <SkeletonBlock variant="card" count={4} /> : students.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((student) => (
            <li key={student.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{student.name}</h2><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800">{student.status}</span></div>
              <dl className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300"><div className="flex justify-between gap-2"><dt>Admission no.</dt><dd>{student.admissionNo ?? '—'}</dd></div><div className="flex justify-between gap-2"><dt>Grade</dt><dd>{student.grade ?? '—'}</dd></div><div className="flex justify-between gap-2"><dt>Section</dt><dd>{student.section?.label ?? 'Not assigned'}</dd></div></dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => startEdit(student)} className="min-h-[44px] rounded-lg border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Edit</button>
                <button type="button" disabled={saving} onClick={() => void resetPassword(student)} className="min-h-[44px] rounded-lg border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60">Reset password</button>
                <button type="button" disabled={saving} onClick={() => void removeStudent(student)} className="min-h-[44px] rounded-lg border border-red-300 px-3 text-sm text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60">Remove</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-dashed p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">No students found.</p>}
      <div className="flex items-center justify-between">
        <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="min-h-[44px] rounded-lg border px-4 disabled:opacity-50">Previous</button>
        <span aria-live="polite" className="text-sm">Page {page} of {totalPages}</span>
        <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="min-h-[44px] rounded-lg border px-4 disabled:opacity-50">Next</button>
      </div>

      {editing ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-student-title">
        <form onSubmit={saveStudent} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <h2 id="edit-student-title" className="text-lg font-semibold">Edit student</h2>
          <div><label htmlFor="edit-student-name" className="mb-1 block text-sm font-medium">Name</label><input id="edit-student-name" required value={editName} onChange={(event) => setEditName(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
          <div><label htmlFor="edit-admission-number" className="mb-1 block text-sm font-medium">Admission number</label><input id="edit-admission-number" value={editAdmissionNo} onChange={(event) => setEditAdmissionNo(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
          <div><label htmlFor="edit-section" className="mb-1 block text-sm font-medium">Section</label><select id="edit-section" value={editSectionId} onChange={(event) => setEditSectionId(event.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950"><option value="">Not assigned</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}</select></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditing(null)} className="min-h-[44px] rounded-lg border px-4">Cancel</button><InlineSpinner loading={saving} label="Save student" loadingLabel="Saving…" type="submit" className="rounded-lg bg-blue-700 px-4 font-semibold text-white" /></div>
        </form>
      </div> : null}

      {temporaryPassword ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="temporary-password-title">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <h2 id="temporary-password-title" className="text-lg font-semibold">Temporary password</h2>
          <p className="rounded-lg bg-slate-100 p-4 font-mono text-lg dark:bg-slate-800" aria-label="Temporary password">{temporaryPassword}</p>
          <p className="text-sm text-slate-600 dark:text-slate-300">This password is shown once. Share it privately; the student must change it.</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setTemporaryPassword('')} className="min-h-[44px] rounded-lg border px-4">Close</button><button type="button" onClick={() => void copyPassword()} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-semibold text-white">Copy</button></div>
        </div>
      </div> : null}
      </> : (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Pending link requests</h2>
          {linkRequests.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-slate-600">No pending link requests.</p> : linkRequests.map((row) => (
            <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="font-semibold">{row.name} <span className="font-normal text-slate-500">· {row.type}</span></h3><p className="text-sm text-slate-600">{row.email}</p><p className="mt-1 text-sm text-slate-600">Admission no.: {row.admissionNo ?? '—'} · Requested {new Date(row.requestedAt).toLocaleDateString()}</p></div>
                {row.hasPaidPlan ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Paid personal plan</span> : null}
              </div>
              {row.type === 'student' ? (
                <label className="mt-4 block max-w-sm text-sm font-medium">Active-year section
                  <select value={linkSectionIds[row.id] ?? row.sectionId ?? ''} onChange={(event) => setLinkSectionIds((state) => ({ ...state, [row.id]: event.target.value }))} className="mt-1 min-h-[44px] w-full rounded-lg border px-3 dark:border-slate-600 dark:bg-slate-950">
                    <option value="">Choose section</option>
                    {sections.filter((section) => section.academicYear?.status === 'ACTIVE').map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}
                  </select>
                </label>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={() => void decideLinkRequest(row, true)} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">Approve</button>
                <button type="button" disabled={saving} onClick={() => void decideLinkRequest(row, false)} className="min-h-[44px] rounded-lg border border-red-300 px-4 font-semibold text-red-700 disabled:opacity-50">Reject</button>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  )
}
