'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { InlineSpinner } from '@/components/shared/loaders'
import { type Board } from '@/lib/academic-year'
import { DEFAULT_TRIAL_DAYS, DEFAULT_TRIAL_SEAT_CAP } from '@/lib/school-config'

const BOARDS: Board[] = ['CBSE', 'ICSE', 'STATE_BOARD', 'COMMON_CORE', 'OTHER']
const today = new Date().toISOString().slice(0, 10)
const defaultTrialEnd = new Date(Date.now() + DEFAULT_TRIAL_DAYS * 86400000).toISOString().slice(0, 10)

export default function NewSchoolPage() {
  const [name, setName] = useState('')
  const [boards, setBoards] = useState<Board[]>([])
  const [city, setCity] = useState('')
  const [adminName, setAdminName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [plan, setPlan] = useState<'TRIAL' | 'LICENCE'>('TRIAL')
  const [maxStudents, setMaxStudents] = useState(String(DEFAULT_TRIAL_SEAT_CAP))
  const [startsAt, setStartsAt] = useState(today)
  const [trialEndsAt, setTrialEndsAt] = useState(defaultTrialEnd)
  const [endsAt, setEndsAt] = useState('')
  const [invoiceRef, setInvoiceRef] = useState('')
  const [setupLink, setSetupLink] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [leadId, setLeadId] = useState('')

  useEffect(() => {
    const requestedLeadId = new URLSearchParams(window.location.search).get('leadId')
    if (!requestedLeadId) return
    setLeadId(requestedLeadId)
    fetch(`/api/admin/school-leads?id=${encodeURIComponent(requestedLeadId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'Could not load school lead')
        const lead = result.leads?.[0]
        if (!lead) throw new Error('School lead not found')
        setName(lead.schoolName ?? '')
        setAdminName(lead.contactName ?? '')
        setAdminEmail(lead.email ?? '')
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load school lead'))
  }, [])

  function toggleBoard(board: Board) {
    setBoards((current) => current.includes(board) ? current.filter((value) => value !== board) : [...current, board])
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)
    try {
      const response = await fetch('/api/admin/schools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, boards, city, adminName, adminEmail, plan, maxStudents: Number(maxStudents),
          ...(leadId ? { leadId } : {}),
          startsAt, trialEndsAt: plan === 'TRIAL' ? trialEndsAt : null,
          endsAt: plan === 'LICENCE' && endsAt ? endsAt : null, invoiceRef,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error ?? 'Could not create school')
        return
      }
      setSetupLink(`${window.location.origin}${result.setupLink}`)
      setMessage(`Created ${result.school.name} with code ${result.school.schoolCode}. Send this setup link to the school admin; it is shown only once.`)
    } catch {
      setError('Network error while creating school')
    } finally {
      setLoading(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(setupLink)
      setMessage('Setup link copied. Send it to the school admin.')
    } catch {
      setError('Could not copy the setup link. Select and copy it manually.')
    }
  }

  return (
    <div className="min-h-full bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl">
        <Link href="/admin/schools" className="inline-flex min-h-[44px] items-center text-sm font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-cyan-300">← Schools</Link>
        <h1 className="mt-3 text-2xl font-bold">Create school</h1>
        <form onSubmit={submit} className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label htmlFor="school-name" className="mb-1.5 block text-sm font-medium">School name</label>
            <input id="school-name" required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Boards</legend>
            <div className="flex flex-wrap gap-3">
              {BOARDS.map((board) => <label key={board} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 px-3 dark:border-slate-700">
                <input type="checkbox" checked={boards.includes(board)} onChange={() => toggleBoard(board)} className="h-4 w-4 accent-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500" />
                <span>{board.replace('_', ' ')}</span>
              </label>)}
            </div>
          </fieldset>
          <div>
            <label htmlFor="school-city" className="mb-1.5 block text-sm font-medium">City</label>
            <input id="school-city" maxLength={100} value={city} onChange={(event) => setCity(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="admin-name" className="mb-1.5 block text-sm font-medium">First admin name</label><input id="admin-name" required maxLength={100} value={adminName} onChange={(event) => setAdminName(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            <div><label htmlFor="admin-email" className="mb-1.5 block text-sm font-medium">First admin email</label><input id="admin-email" type="email" required maxLength={255} value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="plan" className="mb-1.5 block text-sm font-medium">Plan</label><select id="plan" value={plan} onChange={(event) => setPlan(event.target.value as 'TRIAL' | 'LICENCE')} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"><option value="TRIAL">Trial</option><option value="LICENCE">Licence</option></select></div>
            <div><label htmlFor="max-students" className="mb-1.5 block text-sm font-medium">Maximum students</label><input id="max-students" type="number" min={1} required value={maxStudents} onChange={(event) => setMaxStudents(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="starts-at" className="mb-1.5 block text-sm font-medium">Starts at</label><input id="starts-at" type="date" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
            {plan === 'TRIAL' ? <div><label htmlFor="trial-ends" className="mb-1.5 block text-sm font-medium">Trial ends</label><input id="trial-ends" type="date" required value={trialEndsAt} onChange={(event) => setTrialEndsAt(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div> : <div><label htmlFor="ends-at" className="mb-1.5 block text-sm font-medium">Licence ends (optional)</label><input id="ends-at" type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>}
          </div>
          <div><label htmlFor="invoice-ref" className="mb-1.5 block text-sm font-medium">Invoice reference</label><input id="invoice-ref" maxLength={100} value={invoiceRef} onChange={(event) => setInvoiceRef(event.target.value)} className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /></div>
          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          {message ? <p role="status" aria-live="polite" className="text-sm text-green-800">{message}</p> : null}
          {setupLink ? <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
            <p className="text-sm font-semibold">Send this link to the school admin. It can only be viewed here once.</p>
            <div className="flex flex-wrap gap-2"><input aria-label="One-time school admin setup link" readOnly value={setupLink} className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-blue-200 bg-white px-3 text-sm dark:bg-slate-900" /><button type="button" onClick={() => void copyLink()} className="min-h-[44px] rounded-lg bg-blue-700 px-4 font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Copy</button></div>
          </div> : null}
          {!setupLink ? <div aria-live="polite"><InlineSpinner type="submit" loading={loading} label="Create school" loadingLabel="Creating school..." className="bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" /></div> : null}
        </form>
      </div>
    </div>
  )
}
