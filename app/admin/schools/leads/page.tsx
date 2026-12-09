'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { SkeletonBlock } from '@/components/shared/loaders'

type Lead = {
  id: string
  schoolName: string | null
  contactName: string | null
  email: string | null
  phone: string | null
  studentCount: number | null
  source: string | null
  status: 'NEW' | 'CONTACTED' | 'WON' | 'LOST'
  notes: string | null
  createdAt: string
}

const STATUSES: Lead['status'][] = ['NEW', 'CONTACTED', 'WON', 'LOST']

export default function SchoolLeadsPage() {
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState('')

  useEffect(() => {
    fetch('/api/admin/school-leads', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'Could not load school leads')
        setLeads(result.leads)
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load school leads'))
  }, [])

  function updateLead(id: string, updates: Partial<Lead>) {
    setLeads((current) => current?.map((lead) => lead.id === id ? { ...lead, ...updates } : lead) ?? null)
  }

  async function saveLead(lead: Lead, updates: { status?: Lead['status']; notes?: string | null }) {
    setSavingId(lead.id)
    setError('')
    try {
      const response = await fetch('/api/admin/school-leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: lead.id, ...updates }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not update lead')
      updateLead(lead.id, result.lead)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update lead')
    } finally {
      setSavingId('')
    }
  }

  if (!leads && !error) {
    return <div className="space-y-5 p-6"><SkeletonBlock variant="text" count={2} /><SkeletonBlock variant="card" count={3} /></div>
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Schools</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950 dark:text-white">School leads</h1>
        </div>
        <Link href="/admin/schools" className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:hover:bg-slate-800">View schools</Link>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {!leads?.length && !error ? <p className="mt-6 rounded-xl border border-dashed border-slate-300 p-10 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">No school leads yet.</p> : null}
      {!!leads?.length ? (
        <>
          <div className="mt-6 hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>{['Date', 'School', 'Contact', 'Email', 'Phone', 'Students', 'Source', 'Status', 'Notes', ''].map((heading) => <th key={heading} scope="col" className="px-3 py-3">{heading}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {leads.map((lead) => <tr key={lead.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-3">{new Date(lead.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-3 font-semibold">{lead.schoolName ?? '—'}</td>
                  <td className="px-3 py-3">{lead.contactName ?? '—'}</td>
                  <td className="px-3 py-3">{lead.email ?? '—'}</td>
                  <td className="px-3 py-3">{lead.phone ?? '—'}</td>
                  <td className="px-3 py-3">{lead.studentCount ?? '—'}</td>
                  <td className="px-3 py-3">{lead.source ?? '—'}</td>
                  <td className="px-3 py-3"><StatusSelect lead={lead} onSave={(status) => void saveLead(lead, { status })} saving={savingId === lead.id} /></td>
                  <td className="px-3 py-3"><NotesEditor lead={lead} onSave={(notes) => void saveLead(lead, { notes })} saving={savingId === lead.id} /></td>
                  <td className="px-3 py-3"><CreateSchoolLink lead={lead} /></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="mt-6 grid gap-4 lg:hidden">
            {leads.map((lead) => (
              <article key={lead.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="font-bold">{lead.schoolName ?? 'School enquiry'}</h2><p className="text-sm text-slate-600 dark:text-slate-300">{lead.contactName ?? '—'} · {lead.email ?? '—'}</p></div>
                  <span className="text-xs text-slate-500">{new Date(lead.createdAt).toLocaleDateString()}</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm"><div><dt className="text-slate-500">Phone</dt><dd>{lead.phone ?? '—'}</dd></div><div><dt className="text-slate-500">Students</dt><dd>{lead.studentCount ?? '—'}</dd></div><div><dt className="text-slate-500">Source</dt><dd>{lead.source ?? '—'}</dd></div></dl>
                <label className="block text-sm font-semibold">Status<StatusSelect lead={lead} onSave={(status) => void saveLead(lead, { status })} saving={savingId === lead.id} /></label>
                <label className="block text-sm font-semibold">Notes<NotesEditor lead={lead} onSave={(notes) => void saveLead(lead, { notes })} saving={savingId === lead.id} /></label>
                <CreateSchoolLink lead={lead} />
              </article>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}

function StatusSelect({ lead, onSave, saving }: { lead: Lead; onSave: (status: Lead['status']) => void; saving: boolean }) {
  return (
    <select aria-label={`Status for ${lead.schoolName ?? lead.email ?? 'lead'}`} disabled={saving} value={lead.status} onChange={(event) => onSave(event.target.value as Lead['status'])} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-900">
      {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
    </select>
  )
}

function NotesEditor({ lead, onSave, saving }: { lead: Lead; onSave: (notes: string) => void; saving: boolean }) {
  const [value, setValue] = useState(lead.notes ?? '')
  useEffect(() => setValue(lead.notes ?? ''), [lead.notes])
  return (
    <div className="space-y-1">
      <textarea aria-label={`Notes for ${lead.schoolName ?? lead.email ?? 'lead'}`} maxLength={500} rows={2} value={value} onChange={(event) => setValue(event.target.value)} className="w-full min-w-40 rounded-lg border border-slate-300 bg-white p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-900" />
      <button type="button" disabled={saving || value === (lead.notes ?? '')} onClick={() => onSave(value)} className="min-h-[36px] rounded-md border border-slate-300 px-2 text-xs font-semibold hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">Save notes</button>
    </div>
  )
}

function CreateSchoolLink({ lead }: { lead: Lead }) {
  return <Link href={`/admin/schools/new?leadId=${encodeURIComponent(lead.id)}`} className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">Create school</Link>
}
