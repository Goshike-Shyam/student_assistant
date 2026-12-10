'use client'

import { useEffect, useMemo, useState } from 'react'
import { FullOverlay } from '@/components/shared/loaders'

type Section = { id: string; grade: string; label: string; board: string }
type RolloverItem = {
  id: string
  userId: string
  name: string
  admissionNo: string
  from: string
  to: string | null
  action: string
  status: string
  error: string | null
}
type RolloverStatus = {
  id: string
  status: string
  options: {
    newYear: { label: string; startDate: string; endDate: string }
    topGrade: number
    carryTeachers: boolean
    sectionMap: Record<string, string>
    phase: string
  }
  planHash: string
  counts: { total: number; pending: number; done: number; failed: number; leaving: number }
  warnings: string[]
  sections: { from: Section[]; to: Section[] }
  items: RolloverItem[]
}

const STEPS = ['New year', 'Section mapping', 'Student exceptions', 'Review', 'Run', 'Result']

export function SchoolYearEndWizard({ apiBase }: { apiBase: string }) {
  const [step, setStep] = useState(0)
  const [rollover, setRollover] = useState<RolloverStatus | null>(null)
  const [label, setLabel] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [topGrade, setTopGrade] = useState(12)
  const [carryTeachers, setCarryTeachers] = useState(true)
  const [sectionMap, setSectionMap] = useState<Record<string, string>>({})
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [repeatTarget, setRepeatTarget] = useState('')
  const [progress, setProgress] = useState(0)
  const [running, setRunning] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const failedItems = useMemo(() => rollover?.items.filter((item) => item.status === 'FAILED') ?? [], [rollover])

  async function loadStatus() {
    const response = await fetch(apiBase, { cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error ?? 'Could not load rollover status.')
    setRollover(result)
    if (result?.options?.newYear) {
      setLabel(result.options.newYear.label)
      setStartDate(result.options.newYear.startDate.slice(0, 10))
      setEndDate(result.options.newYear.endDate.slice(0, 10))
      setTopGrade(result.options.topGrade)
      setCarryTeachers(result.options.carryTeachers)
      setSectionMap(result.options.sectionMap ?? {})
    }
    if (result?.status === 'RUNNING') setStep(4)
    else if (result?.status === 'DONE' || result?.status === 'PARTIAL') setStep(5)
    else if (result) setStep(1)
  }

  useEffect(() => {
    loadStatus().catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load rollover status.'))
  }, [apiBase])

  async function requestJson(path: string, method: string, body?: unknown) {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.message ?? result.error ?? 'Rollover request failed.')
    return result
  }

  async function plan() {
    setLoading(true)
    setError('')
    try {
      const result = await requestJson('', 'POST', {
        newYear: { label, startDate, endDate },
        topGrade,
        carryTeachers,
      })
      setRollover((previous) => previous ? { ...previous, ...result } : result)
      setSectionMap(result.sectionMap ?? {})
      await loadStatus()
      setStep(1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create rollover plan.')
    } finally {
      setLoading(false)
    }
  }

  async function applySectionMap() {
    if (!rollover) return
    setLoading(true)
    setError('')
    try {
      await requestJson('', 'POST', {
        newYear: { label, startDate, endDate },
        topGrade,
        carryTeachers,
        sectionMap,
      })
      await loadStatus()
      setStep(2)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update section mapping.')
    } finally {
      setLoading(false)
    }
  }

  async function updateSelected(action: 'REPEAT' | 'LEAVE') {
    if (!rollover || selectedIds.length === 0) return
    setLoading(true)
    setError('')
    try {
      await requestJson('/items', 'PATCH', {
        userIds: selectedIds,
        action,
        ...(action === 'REPEAT' && repeatTarget ? { toSectionId: repeatTarget } : {}),
      })
      setSelectedIds([])
      await loadStatus()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update student exceptions.')
    } finally {
      setLoading(false)
    }
  }

  async function runRollover(retry = false) {
    if (running) return
    setRunning(true)
    setError('')
    setStep(4)
    let first = !retry && rollover?.status === 'DRAFT'
    try {
      if (retry) await requestJson('/retry', 'POST', {})
      while (true) {
        const result = await requestJson('/step', 'POST', first
          ? { confirm: 'PROMOTE', planHash: rollover?.planHash }
          : {})
        first = false
        if (result.total > 0) {
          setProgress(Math.round((result.done + result.failed) / result.total * 100))
        }
        if (result.phase === 'DONE') {
          setProgress(100)
          await loadStatus()
          setStep(5)
          break
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Rollover paused. Refresh or resume to continue.')
      await loadStatus().catch(() => undefined)
    } finally {
      setRunning(false)
    }
  }

  async function cancelDraft() {
    if (!window.confirm('Cancel this draft rollover? The planned academic year sections will remain.')) return
    setLoading(true)
    setError('')
    try {
      await requestJson('', 'DELETE')
      setRollover(null)
      setStep(0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not cancel this draft.')
    } finally {
      setLoading(false)
    }
  }

  const filteredItems = (rollover?.items ?? []).filter((item) => {
    const term = search.trim().toLowerCase()
    return !term || item.name.toLowerCase().includes(term) || item.admissionNo.toLowerCase().includes(term)
  })

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-sm font-medium text-amber-700">Academic year</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">Year-end rollover</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          Promotion cannot be undone from the app. Old classes and results stay readable as history. New admissions join through invites after the year switches.
        </p>
      </header>

      <nav aria-label="Rollover steps" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((name, index) => (
          <div key={name} aria-current={step === index ? 'step' : undefined} className={`rounded-lg border p-3 text-sm ${step === index ? 'border-blue-700 bg-blue-50 font-semibold text-blue-900' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
            <span className="mr-2">{index + 1}.</span>{name}
          </div>
        ))}
      </nav>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}

      {step === 0 ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">1. New year</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">Year label<input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={20} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
            <label className="text-sm font-medium">Top grade<input type="number" min={1} max={12} value={topGrade} onChange={(event) => setTopGrade(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
            <label className="text-sm font-medium">Start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
            <label className="text-sm font-medium">End date<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 dark:border-slate-700 dark:bg-slate-800" /></label>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={carryTeachers} onChange={(event) => setCarryTeachers(event.target.checked)} />Keep the same teachers for each subject</label>
          <button type="button" disabled={loading || !label || !startDate || !endDate} onClick={() => void plan()} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white disabled:opacity-50">{loading ? 'Planning…' : 'Create plan'}</button>
        </section>
      ) : null}

      {step === 1 && rollover ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">2. Section mapping</h2>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead><tr><th className="p-2">Current section</th><th className="p-2">Next-year section</th><th className="p-2">Students</th></tr></thead>
              <tbody>{rollover.sections.from.map((source) => {
                const targetGrade = String(Number(source.grade) + 1)
                const choices = rollover.sections.to.filter((target) => target.grade === targetGrade)
                const targetId = sectionMap[source.id] ?? ''
                return <tr key={source.id} className="border-t border-slate-200 dark:border-slate-700">
                  <td className="p-2">{source.grade}-{source.label} ({source.board})</td>
                  <td className="p-2"><select value={targetId} onChange={(event) => setSectionMap((map) => ({ ...map, [source.id]: event.target.value }))} className="min-h-10 rounded border px-2 dark:bg-slate-800"><option value="">No target</option>{choices.map((target) => <option key={target.id} value={target.id}>{target.grade}-{target.label}</option>)}</select></td>
                  <td className="p-2">{rollover.items.filter((item) => item.from === `${source.grade}-${source.label}`).length}</td>
                </tr>
              })}</tbody>
            </table>
          </div>
          <div className="space-y-3 sm:hidden">{rollover.sections.from.map((source) => {
            const choices = rollover.sections.to.filter((target) => target.grade === String(Number(source.grade) + 1))
            return <div key={source.id} className="rounded-lg border p-3">
              <p className="font-semibold">{source.grade}-{source.label} · {source.board}</p>
              <label className="mt-2 block text-sm">Next-year section<select value={sectionMap[source.id] ?? ''} onChange={(event) => setSectionMap((map) => ({ ...map, [source.id]: event.target.value }))} className="mt-1 min-h-10 w-full rounded border px-2 dark:bg-slate-800"><option value="">No target</option>{choices.map((target) => <option key={target.id} value={target.id}>{target.grade}-{target.label}</option>)}</select></label>
            </div>
          })}</div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={loading} onClick={() => void applySectionMap()} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white disabled:opacity-50">Save mapping</button>
            <button type="button" onClick={() => setStep(2)} className="min-h-11 rounded-lg border px-5 font-semibold">Continue</button>
          </div>
        </section>
      ) : null}

      {step === 2 && rollover ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">3. Student exceptions</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{rollover.counts.pending} students pending · {rollover.counts.leaving} leaving at top grade</p>
          <div className="flex flex-wrap gap-3">
            <label className="sr-only" htmlFor="rollover-student-search">Search students</label>
            <input id="rollover-student-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or admission number" className="min-h-11 min-w-64 flex-1 rounded-lg border px-3 dark:bg-slate-800" />
            <button type="button" disabled={!selectedIds.length || loading} onClick={() => void updateSelected('REPEAT')} className="min-h-11 rounded-lg border px-4 font-semibold disabled:opacity-50">Repeat selected</button>
            <button type="button" disabled={!selectedIds.length || loading} onClick={() => void updateSelected('LEAVE')} className="min-h-11 rounded-lg border border-red-300 px-4 font-semibold text-red-700 disabled:opacity-50">Leave school</button>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={filteredItems.length > 0 && filteredItems.every((item) => selectedIds.includes(item.userId))} onChange={(event) => setSelectedIds(event.target.checked ? filteredItems.map((item) => item.userId) : [])} />Select visible students</label>
          <div className="max-h-[28rem] space-y-2 overflow-auto">
            {filteredItems.map((item) => (
              <label key={item.userId} className="flex min-h-12 items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                <input type="checkbox" checked={selectedIds.includes(item.userId)} onChange={(event) => setSelectedIds((ids) => event.target.checked ? [...ids, item.userId] : ids.filter((id) => id !== item.userId))} />
                <span className="min-w-0 flex-1"><span className="font-medium">{item.name || item.userId}</span><span className="ml-2 text-slate-500">{item.admissionNo}</span></span>
                <span className="text-slate-600">{item.from} → {item.to ?? item.action}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setStep(3)} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white">Review plan</button>
            {rollover.status === 'DRAFT' ? <button type="button" disabled={loading} onClick={() => void cancelDraft()} className="min-h-11 rounded-lg border px-5 font-semibold">Cancel draft</button> : null}
          </div>
        </section>
      ) : null}

      {step === 3 && rollover ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">4. Review</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-slate-500">Students</dt><dd className="font-semibold">{rollover.counts.total}</dd></div>
            <div><dt className="text-slate-500">Promote or repeat</dt><dd className="font-semibold">{rollover.items.filter((item) => item.action !== 'LEAVE').length}</dd></div>
            <div><dt className="text-slate-500">Leave school</dt><dd className="font-semibold">{rollover.counts.leaving}</dd></div>
          </dl>
          {rollover.warnings.length ? <div><h3 className="font-semibold">Warnings</h3><ul className="mt-2 list-inside list-disc text-sm text-amber-800">{rollover.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div> : null}
          <a href={`${apiBase}/${rollover.id}/report.csv`} className="inline-flex min-h-11 items-center rounded-lg border px-4 font-semibold">Download plan CSV</a>
          <div>
            <label htmlFor="rollover-confirm" className="block text-sm font-medium">Type PROMOTE to confirm</label>
            <input id="rollover-confirm" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 min-h-11 w-full max-w-sm rounded-lg border px-3 dark:bg-slate-800" />
          </div>
          <button type="button" disabled={confirmation !== 'PROMOTE' || loading} onClick={() => void runRollover()} className="min-h-11 rounded-lg bg-red-700 px-5 font-semibold text-white disabled:opacity-50">Confirm and run rollover</button>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">5. Run</h2>
          <p aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">{rollover?.counts.done ?? 0} of {rollover?.counts.total ?? 0} students processed</p>
          <div className="h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Rollover progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <div className="h-full bg-blue-700 transition-all" style={{ width: `${progress}%` }} />
          </div>
          {!running ? <button type="button" onClick={() => void runRollover()} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white">Resume rollover</button> : null}
        </section>
      ) : null}

      {step === 5 && rollover ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">6. Result</h2>
          <p role="status" aria-live="polite" className="text-sm">{rollover.status}: {rollover.counts.done} completed, {rollover.counts.failed} failed, {rollover.counts.total} total.</p>
          <a href={`${apiBase}/${rollover.id}/report.csv`} className="inline-flex min-h-11 items-center rounded-lg border px-4 font-semibold">Download result CSV</a>
          {failedItems.length ? (
            <div>
              <h3 className="font-semibold">Failed students</h3>
              <ul className="mt-2 space-y-2 text-sm">{failedItems.map((item) => <li key={item.id} className="rounded border border-red-200 p-3">{item.name} · {item.admissionNo}: {item.error}</li>)}</ul>
              <button type="button" disabled={running} onClick={() => void runRollover(true)} className="mt-4 min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white disabled:opacity-50">Retry failed</button>
            </div>
          ) : null}
        </section>
      ) : null}
      <FullOverlay
        visible={running}
        message="Updating academic year"
        subMessage={`${rollover?.counts.done ?? 0} of ${rollover?.counts.total ?? 0} students processed`}
        accentColor="blue"
        progress={progress}
      />
    </main>
  )
}
