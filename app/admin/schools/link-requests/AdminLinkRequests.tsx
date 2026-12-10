'use client'

import { useEffect, useState } from 'react'

type LinkRequestRow = {
  id: string
  type: string
  name: string
  email: string
  school: { id: string; name: string }
  admissionNo: string | null
  section: string | null
  planSnapshot: { subscription_status?: string | null; trial_ends_at?: string | null }
  requestedAt: string
  schoolNote: string | null
  status: string
  decisionMode: string | null
  platformNote: string | null
  error: string | null
}

type DecisionMode = 'KEEP_BOTH' | 'SCHOOL_REPLACES' | 'REJECT'

export function AdminLinkRequests() {
  const [tab, setTab] = useState<'pending' | 'decided'>('pending')
  const [requests, setRequests] = useState<LinkRequestRow[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [selected, setSelected] = useState<LinkRequestRow | null>(null)
  const [mode, setMode] = useState<DecisionMode>('KEEP_BOTH')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/admin/link-requests${tab === 'decided' ? '?tab=decided' : ''}`, { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not load requests.')
      setRequests(result.requests ?? [])
      setPendingCount(result.pendingCount ?? 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load requests.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [tab])

  async function decide() {
    if (!selected) return
    if ((mode === 'SCHOOL_REPLACES' || mode === 'REJECT') && !note.trim()) {
      setError('A note is required for this decision.')
      return
    }
    const warning = mode === 'SCHOOL_REPLACES'
      ? 'This ends the personal plan. Refunds are handled manually. Continue?'
      : mode === 'REJECT'
        ? 'Reject this school link request?'
        : 'Keep the personal plan untouched while school access applies for the valid licence period?'
    if (!window.confirm(warning)) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch(`/api/admin/link-requests/${selected.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, note }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? result.message ?? 'Could not decide this request.')
      setMessage('Decision recorded.')
      setSelected(null)
      setNote('')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not decide this request.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">School link requests</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Review school approvals for users with a personal subscription.</p>
      </header>
      <div role="tablist" aria-label="School link request status" className="flex gap-2">
        <button role="tab" aria-selected={tab === 'pending'} onClick={() => setTab('pending')} className="min-h-11 rounded-lg border px-4 font-medium">Pending ({pendingCount})</button>
        <button role="tab" aria-selected={tab === 'decided'} onClick={() => setTab('decided')} className="min-h-11 rounded-lg border px-4 font-medium">Decided</button>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {message ? <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p> : null}
      {loading ? <p role="status">Loading requests…</p> : requests.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-slate-600">No requests in this tab.</p> : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['Type', 'Name / email', 'School', 'Admission no.', 'Section', 'Plan snapshot', 'Requested', 'School note', 'Decision'].map((heading) => <th key={heading} className="p-3 font-semibold">{heading}</th>)}</tr></thead>
            <tbody>{requests.map((row) => (
              <tr key={row.id} className="border-t border-slate-200 align-top dark:border-slate-800">
                <td className="p-3">{row.type}</td>
                <td className="p-3"><p className="font-medium">{row.name}</p><p className="text-slate-500">{row.email}</p></td>
                <td className="p-3"><a className="text-blue-700 underline" href={`/admin/schools/${row.school.id}`}>{row.school.name}</a></td>
                <td className="p-3">{row.admissionNo ?? '—'}</td>
                <td className="p-3">{row.section ?? '—'}</td>
                <td className="p-3">{row.planSnapshot.subscription_status ?? '—'}{row.planSnapshot.trial_ends_at ? <p className="text-xs text-slate-500">Ends {new Date(row.planSnapshot.trial_ends_at).toLocaleDateString()}</p> : null}</td>
                <td className="p-3">{new Date(row.requestedAt).toLocaleString()}</td>
                <td className="p-3">{row.schoolNote ?? '—'}</td>
                <td className="p-3">
                  {tab === 'pending' ? <button type="button" onClick={() => { setSelected(row); setMode('KEEP_BOTH'); setNote(''); setError('') }} className="min-h-9 rounded-lg bg-blue-700 px-3 font-semibold text-white">Decide</button> : <span>{row.decisionMode ?? row.status}{row.error ? <p className="text-xs text-red-700">{row.error}</p> : null}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {selected ? (
        <div role="dialog" aria-modal="true" aria-labelledby="link-decision-heading" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 id="link-decision-heading" className="text-xl font-bold">Decide school link request</h2>
            <p className="text-sm text-slate-600">{selected.name} · {selected.school.name}</p>
            <fieldset className="space-y-3">
              <legend className="sr-only">Decision mode</legend>
              <label className="flex gap-3"><input type="radio" name="link-decision" checked={mode === 'KEEP_BOTH'} onChange={() => setMode('KEEP_BOTH')} /><span><strong>Keep both plans</strong><span className="block text-sm text-slate-600">Keep the personal plan untouched; school access applies while the school licence is valid.</span></span></label>
              <label className="flex gap-3"><input type="radio" name="link-decision" checked={mode === 'SCHOOL_REPLACES'} onChange={() => setMode('SCHOOL_REPLACES')} /><span><strong className="text-red-700">School replaces personal plan</strong><span className="block text-sm text-red-700">Ends the personal plan; refunds are handled manually.</span></span></label>
              <label className="flex gap-3"><input type="radio" name="link-decision" checked={mode === 'REJECT'} onChange={() => setMode('REJECT')} /><span><strong>Reject</strong></span></label>
            </fieldset>
            {mode !== 'KEEP_BOTH' ? <div><label htmlFor="link-decision-note" className="mb-1 block text-sm font-medium">Required note</label><textarea id="link-decision-note" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} className="min-h-24 w-full rounded-lg border p-3 dark:bg-slate-800" /></div> : null}
            <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setSelected(null)} className="min-h-11 rounded-lg border px-4">Cancel</button><button type="button" disabled={saving} onClick={() => void decide()} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Confirm decision'}</button></div>
          </section>
        </div>
      ) : null}
    </main>
  )
}
