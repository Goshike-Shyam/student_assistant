'use client'

import { useEffect, useState } from 'react'
import { SchoolBadge } from '@/components/school/SchoolBadge'

type SchoolLinkState = {
  linked: boolean
  school?: { name: string; logoUrl: string | null }
  section?: string | null
  admissionNo?: string | null
  pending?: {
    id: string
    status: string
    school: { name: string; logoUrl: string | null }
    admissionNo: string | null
  } | null
}

export function MySchoolCard({ email }: { email: string }) {
  const [data, setData] = useState<SchoolLinkState | null>(null)
  const [codeOrToken, setCodeOrToken] = useState('')
  const [admissionNo, setAdmissionNo] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function refresh() {
    const response = await fetch('/api/student/school-link', { cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error ?? 'Could not load school details.')
    setData(result)
  }

  useEffect(() => {
    refresh()
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load school details.'))
      .finally(() => setLoading(false))
  }, [])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/student/school-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codeOrToken: codeOrToken.trim(), admissionNo: admissionNo.trim() }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not request a school link.')
      setCodeOrToken('')
      setAdmissionNo('')
      setNotice('Your school link request has been sent.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not request a school link.')
    } finally {
      setSaving(false)
    }
  }

  async function withdraw() {
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/student/school-link', { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not withdraw the request.')
      setNotice('Your request was withdrawn.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not withdraw the request.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="my-school-heading" className="rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-sm">
      <h2 id="my-school-heading" className="mb-3 text-lg font-semibold text-slate-900">My school</h2>
      {error ? <p role="alert" className="mb-3 text-sm text-red-700">{error}</p> : null}
      {notice ? <p role="status" className="mb-3 text-sm text-emerald-800">{notice}</p> : null}
      {loading ? <p className="text-sm text-slate-600">Loading school details…</p> : null}
      {!loading && data?.linked ? (
        <div className="flex items-start gap-3">
          <SchoolBadge name={data.school?.name ?? ''} logoUrl={data.school?.logoUrl ?? null} size={48} />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-slate-900">{data.school?.name}</p>
            {data.section ? <p className="text-slate-600">Section: {data.section}</p> : null}
            {data.admissionNo ? <p className="text-slate-600">Admission number: {data.admissionNo}</p> : null}
            {email.toLowerCase().endsWith('.invalid') ? <p className="text-slate-600">Signed in with school code</p> : null}
          </div>
        </div>
      ) : null}
      {!loading && !data?.linked && data?.pending ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SchoolBadge name={data.pending.school.name} logoUrl={data.pending.school.logoUrl} size={44} />
            <div className="text-sm">
              <p className="font-semibold">{data.pending.school.name}</p>
              <p className="text-slate-600">Request status: {data.pending.status === 'PENDING_PLATFORM' ? 'Waiting for platform review' : 'Waiting for school approval'}</p>
            </div>
          </div>
          <button type="button" disabled={saving} onClick={() => void withdraw()} className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Withdraw request</button>
        </div>
      ) : null}
      {!loading && !data?.linked && !data?.pending ? (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-600">Your grade and subjects will follow your school section. Your personal plan stays active until a decision is made.</p>
          <div>
            <label htmlFor="school-code-or-link" className="mb-1 block text-sm font-medium">School code or invite link</label>
            <input id="school-code-or-link" required value={codeOrToken} onChange={(event) => setCodeOrToken(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label htmlFor="school-admission-number" className="mb-1 block text-sm font-medium">Admission number</label>
            <input id="school-admission-number" required value={admissionNo} onChange={(event) => setAdmissionNo(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <button type="submit" disabled={saving} className="min-h-[44px] rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{saving ? 'Sending request…' : 'Link to a school'}</button>
        </form>
      ) : null}
    </section>
  )
}
