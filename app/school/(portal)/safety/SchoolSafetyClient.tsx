'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { SkeletonBlock } from '@/components/shared/loaders'

type Filters = { from: string; to: string; preset: string; grade: string; sectionId: string; subjectId: string }
type FlagItem = { id: string; date: string; studentName: string; admissionNo: string | null; section: string; reason: string; query: string; status: 'NEW' | 'REVIEWED'; note: string | null }
type SafetyData = { byReason: Array<{ reason: string; count: number }>; items: FlagItem[]; total: number; page: number; pageSize: number; newLast30Days: number }
type SectionOption = { id: string; grade: string; label: string }
type SubjectOption = { id: string; grade: string }

function subtractDays(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days + 1)
  return date.toISOString().slice(0, 10)
}

export function SchoolSafetyClient({
  initialRange,
  sections,
  subjects,
  academicYearRange,
  initialStatus,
  initialReason,
  initialPage,
}: {
  initialRange: Filters
  sections: SectionOption[]
  subjects: SubjectOption[]
  academicYearRange: { from: string; to: string } | null
  initialStatus: string
  initialReason: string
  initialPage: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [draft, setDraft] = useState(initialRange)
  const [applied, setApplied] = useState(initialRange)
  const [statusDraft, setStatusDraft] = useState(initialStatus)
  const [reasonDraft, setReasonDraft] = useState(initialReason)
  const [status, setStatus] = useState(initialStatus)
  const [reason, setReason] = useState(initialReason)
  const [page, setPage] = useState(initialPage)
  const [data, setData] = useState<SafetyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialogItem, setDialogItem] = useState<FlagItem | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async (refresh = false) => {
    setLoading(true)
    setError('')
    const params = new URLSearchParams({
      from: applied.from,
      to: applied.to,
      range: applied.preset,
      page: String(page),
    })
    if (applied.grade) params.set('grade', applied.grade)
    if (applied.sectionId) params.set('sectionId', applied.sectionId)
    if (applied.subjectId) params.set('subjectId', applied.subjectId)
    if (status) params.set('status', status)
    if (reason) params.set('reason', reason)
    if (refresh) params.set('refresh', '1')
    try {
      const response = await fetch(`/api/school/safety?${params}`, { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Unable to load safety flags')
      setData(body.data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load safety flags')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [applied, page, reason, status])

  useEffect(() => { void load() }, [load])

  function applyFilters() {
    setApplied(draft)
    setStatus(statusDraft)
    setReason(reasonDraft)
    setPage(1)
    const params = new URLSearchParams({
      from: draft.from,
      to: draft.to,
      range: draft.preset,
    })
    if (draft.grade) params.set('grade', draft.grade)
    if (draft.sectionId) params.set('sectionId', draft.sectionId)
    if (draft.subjectId) params.set('subjectId', draft.subjectId)
    if (statusDraft) params.set('status', statusDraft)
    if (reasonDraft) params.set('reason', reasonDraft)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  function setPreset(preset: string) {
    let range = { from: draft.from, to: draft.to }
    if (preset === 'academic-year' && academicYearRange) range = academicYearRange
    else if (['7', '30', '90'].includes(preset)) {
      const days = Number(preset)
      range = { from: subtractDays(days), to: new Date().toISOString().slice(0, 10) }
    }
    setDraft({ ...draft, preset, ...range })
  }

  function openReview(item: FlagItem, nextStatus: 'REVIEWED' | 'NEW') {
    setDialogItem({ ...item, status: nextStatus })
    setNote(item.note ?? '')
  }

  async function saveReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialogItem) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/school/safety/${encodeURIComponent(dialogItem.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: dialogItem.status, note }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Unable to update review')
      setDialogItem(null)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update review')
    } finally {
      setSaving(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 25)))
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-medium text-amber-700 dark:text-amber-300">Student safety</p><h1 className="mt-1 text-2xl font-bold sm:text-3xl">Flagged searches</h1></div>
        <button type="button" disabled={loading} onClick={() => { setRefreshing(true); void load(true) }} className="min-h-[44px] rounded-lg border border-slate-300 px-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
      </header>
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">Only the first 80 characters of a flagged search are shown. Full conversations and AI responses are never shown to schools.</p>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800 dark:bg-red-950/40 dark:text-red-100">{error}</p> : null}
      <section aria-label="Safety filters" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-8 dark:border-slate-800 dark:bg-slate-900">
        <label className="text-sm font-medium">Date range<select value={draft.preset} onChange={(event) => setPreset(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>{academicYearRange ? <option value="academic-year">Academic year</option> : null}<option value="custom">Custom</option></select></label>
        <label className="text-sm font-medium">From<input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value, preset: 'custom' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
        <label className="text-sm font-medium">To<input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value, preset: 'custom' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
        <label className="text-sm font-medium">Grade<select value={draft.grade} onChange={(event) => setDraft({ ...draft, grade: event.target.value, sectionId: '' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="">All grades</option>{Array.from(new Set(sections.map((item) => item.grade))).map((grade) => <option key={grade} value={grade}>Grade {grade}</option>)}</select></label>
        <label className="text-sm font-medium">Section<select value={draft.sectionId} onChange={(event) => setDraft({ ...draft, sectionId: event.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="">All sections</option>{sections.filter((item) => !draft.grade || item.grade === draft.grade).map((item) => <option key={item.id} value={item.id}>{item.grade}-{item.label}</option>)}</select></label>
        <label className="text-sm font-medium">Subject<select value={draft.subjectId} onChange={(event) => setDraft({ ...draft, subjectId: event.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="">All subjects</option>{subjects.filter((item) => !draft.grade || item.grade === draft.grade).map((item) => <option key={`${item.grade}-${item.id}`} value={item.id}>{item.id}</option>)}</select></label>
        <label className="text-sm font-medium">Review status<select value={statusDraft} onChange={(event) => setStatusDraft(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="">All statuses</option><option value="NEW">New</option><option value="REVIEWED">Reviewed</option></select></label>
        <label className="text-sm font-medium">Reason<select value={reasonDraft} onChange={(event) => setReasonDraft(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800"><option value="">All reasons</option>{data?.byReason.map((item) => <option key={item.reason} value={item.reason}>{item.reason}</option>)}</select></label>
        <button type="button" onClick={applyFilters} className="min-h-[44px] self-end rounded-lg bg-slate-900 px-4 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-blue-700">Apply</button>
      </section>
      {loading || !data ? <SkeletonBlock variant="table" count={5} /> : (
        <>
          <section aria-label="Flag counts by reason" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">New flags in last 30 days</p><p className="mt-1 text-2xl font-bold">{data.newLast30Days}</p></div>
            {data.byReason.map((item) => <div key={item.reason} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">{item.reason}</p><p className="mt-1 text-2xl font-bold">{item.count}</p></div>)}
          </section>
          {!data.items.length ? <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">No flagged searches in this period.</p> : (
            <section aria-label="Flagged searches" className="space-y-3">
              <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block dark:border-slate-800 dark:bg-slate-900"><table className="w-full text-left text-sm"><thead><tr>{['Date', 'Student', 'Section', 'Reason', 'Search excerpt', 'Review', 'Note', 'Action'].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{data.items.map((item) => <tr key={item.id} className="border-t border-slate-200 dark:border-slate-700"><td className="p-3">{new Date(item.date).toLocaleString()}</td><td className="p-3">{item.studentName}<span className="block text-xs text-slate-500">{item.admissionNo ?? 'No admission number'}</span></td><td className="p-3">{item.section}</td><td className="p-3">{item.reason}</td><td className="max-w-xs p-3 break-words">{item.query}</td><td className="p-3">{item.status}</td><td className="max-w-xs p-3 break-words">{item.note ?? '—'}</td><td className="p-3"><button type="button" onClick={() => openReview(item, item.status === 'NEW' ? 'REVIEWED' : 'NEW')} className="min-h-[44px] rounded-lg border border-slate-300 px-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">{item.status === 'NEW' ? 'Mark reviewed' : 'Reopen'}</button></td></tr>)}</tbody></table></div>
              <div className="grid gap-3 md:hidden">{data.items.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">{new Date(item.date).toLocaleString()}</p><h2 className="mt-1 font-semibold">{item.studentName} <span className="font-normal text-slate-500">{item.admissionNo ?? ''}</span></h2><p className="text-sm">Section {item.section} · {item.reason} · {item.status}</p><p className="mt-2 break-words rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">{item.query}</p>{item.note ? <p className="mt-2 text-sm"><strong>Note:</strong> {item.note}</p> : null}<button type="button" onClick={() => openReview(item, item.status === 'NEW' ? 'REVIEWED' : 'NEW')} className="mt-3 min-h-[44px] rounded-lg border border-slate-300 px-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">{item.status === 'NEW' ? 'Mark reviewed' : 'Reopen'}</button></article>)}</div>
              <div className="flex items-center justify-between"><p className="text-sm">Page {page} of {totalPages} · {data.total} flags</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-50 dark:border-slate-700">Previous</button><button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-50 dark:border-slate-700">Next</button></div></div>
            </section>
          )}
        </>
      )}
      {dialogItem ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="review-title" aria-describedby="review-description" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><h2 id="review-title" className="text-xl font-bold">{dialogItem.status === 'REVIEWED' ? 'Mark flag reviewed' : 'Reopen flag'}</h2><p id="review-description" className="mt-2 text-sm text-slate-600 dark:text-slate-300">Add an optional internal note. The full search conversation is not available here.</p><form onSubmit={saveReview}><label htmlFor="review-note" className="mt-4 block text-sm font-medium">Note (optional)</label><textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} rows={4} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800" /><p className="mt-1 text-right text-xs text-slate-500">{note.length}/300</p><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setDialogItem(null)} className="min-h-[44px] rounded-lg border border-slate-300 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">Cancel</button><button type="submit" disabled={saving} className="min-h-[44px] rounded-lg bg-amber-600 px-4 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-60">{saving ? 'Saving…' : 'Save review'}</button></div></form></section></div> : null}
    </div>
  )
}
