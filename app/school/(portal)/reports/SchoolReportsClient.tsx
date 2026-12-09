'use client'

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { SkeletonBlock } from '@/components/shared/loaders'

type Tab = 'usage' | 'outcomes' | 'teachers'
type Filters = {
  from: string
  to: string
  preset: string
  grade: string
  sectionId: string
  subjectId: string
}
type SectionOption = { id: string; grade: string; label: string }
type SubjectOption = { id: string; grade: string }
type UsageData = {
  summary: {
    totalStudents: number
    activeStudents: number
    activeStudentPercent: number
    researchQueries: number
    practiceTestsGenerated: number
    practiceAttemptsCompleted: number
    selfAssignmentsCreated: number
    classAssignmentsSubmitted: number
    classAssignmentsAssigned: number
    classAssignmentCompletionPercent: number
    sessions: number
    averageSessionMinutes: number
  }
  daily: Array<{ date: string; research: number; practice: number; assignments: number; sessions: number }>
  byGradeSection: Array<{ grade: string; section: string; activityCount: number; activeStudents: number }>
  bySubject: Array<{ subject: string; activityCount: number; activeStudents: number }>
  inactiveStudents: Array<{ id: string; name: string; admissionNo: string | null; grade: string; section: string; lastActive: string | null }>
}
type Student = {
  id: string
  name: string
  admissionNo: string | null
  grade: string
  section: string
  lastActive: string | null
  researchQueries: number
  practiceAttempts: number
  averagePracticePercent: number | null
  classAssignmentsSubmitted: number
  classAssignmentsAssigned: number
}
type OutcomesData = {
  overallPracticeAveragePercent: number | null
  averagePracticeByGrade: Array<{ grade: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  averagePracticeBySection: Array<{ grade: string; section: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  averagePracticeBySubject: Array<{ subject: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  classAssignmentAveragePercent: number | null
  selfAssignmentAveragePercent: number | null
  students: Student[]
  studentTotal: number
  needsAttention: Student[]
  page: number
  pageSize: number
}
type TeachersData = {
  teachers: Array<{ teacherId: string; name: string; email: string; classes: number; assignmentsCreated: number; published: number; submissionRate: number; pendingReview: number; averageReviewHours: number | null }>
  assignments: Array<{ id: string; teacher: string; className: string; subject: string; topic: string; dueDate: string; assigned: number; submitted: number; reviewed: number; released: number; overdue: number }>
}
type Envelope<T> = { data: T; generatedAt: string }

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'usage', label: 'Usage' },
  { id: 'outcomes', label: 'Learning outcomes' },
  { id: 'teachers', label: 'Teachers and assignments' },
]

function dateMinusDays(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days + 1)
  return date.toISOString().slice(0, 10)
}

function pct(value: number | null): string {
  return value == null ? '—' : `${value.toFixed(1)}%`
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : 'No activity yet'
}

export function SchoolReportsClient({
  initialTab,
  initialRange,
  sections,
  subjects,
  academicYearRange,
}: {
  initialTab: Tab
  initialRange: Filters
  sections: SectionOption[]
  subjects: SubjectOption[]
  academicYearRange: { from: string; to: string } | null
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [tab, setTab] = useState<Tab>(initialTab)
  const [draft, setDraft] = useState<Filters>(initialRange)
  const [applied, setApplied] = useState<Filters>(initialRange)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'name' | 'grade' | 'lastActive' | 'practiceAverage'>('name')
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc')
  const [data, setData] = useState<UsageData | OutcomesData | TeachersData | null>(null)
  const [generatedAt, setGeneratedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [tableViews, setTableViews] = useState<Record<string, boolean>>({})
  const [exportOpen, setExportOpen] = useState(false)

  const makeParams = useCallback((includeListState: boolean) => {
    const params = new URLSearchParams({
      from: applied.from,
      to: applied.to,
      range: applied.preset,
    })
    if (applied.grade) params.set('grade', applied.grade)
    if (applied.sectionId) params.set('sectionId', applied.sectionId)
    if (applied.subjectId) params.set('subjectId', applied.subjectId)
    if (includeListState && tab === 'outcomes') {
      params.set('page', String(page))
      if (search.trim()) params.set('search', search.trim())
      params.set('sort', sort)
      params.set('direction', direction)
    }
    return params
  }, [applied, tab, page, search, sort, direction])

  const syncUrl = useCallback((nextTab: Tab, nextFilters: Filters, nextPage = 1) => {
    const params = new URLSearchParams({
      tab: nextTab,
      from: nextFilters.from,
      to: nextFilters.to,
      range: nextFilters.preset,
    })
    if (nextFilters.grade) params.set('grade', nextFilters.grade)
    if (nextFilters.sectionId) params.set('sectionId', nextFilters.sectionId)
    if (nextFilters.subjectId) params.set('subjectId', nextFilters.subjectId)
    if (nextTab === 'outcomes') params.set('page', String(nextPage))
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }, [pathname, router])

  const loadReport = useCallback(async (force = false) => {
    setLoading(true)
    setError('')
    const params = makeParams(true)
    if (force) params.set('refresh', '1')
    try {
      const response = await fetch(`/api/school/reports/${tab}?${params}`, { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Unable to load report')
      setData(body.data)
      setGeneratedAt(body.generatedAt)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load report')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [makeParams, tab])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  function applyFilters() {
    setApplied(draft)
    setPage(1)
    syncUrl(tab, draft)
  }

  function changeTab(nextTab: Tab) {
    setTab(nextTab)
    setPage(1)
    syncUrl(nextTab, applied)
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const currentIndex = TABS.findIndex((item) => item.id === tab)
    const offset = event.key === 'ArrowRight' ? 1 : -1
    const next = TABS[(currentIndex + offset + TABS.length) % TABS.length]
    changeTab(next.id)
    document.getElementById(`report-tab-${next.id}`)?.focus()
  }

  function changePreset(preset: string) {
    let range = { from: draft.from, to: draft.to }
    if (preset === 'academic-year' && academicYearRange) range = academicYearRange
    else if (preset === '7' || preset === '30' || preset === '90') {
      const days = Number(preset)
      range = { from: dateMinusDays(days), to: new Date().toISOString().slice(0, 10) }
    }
    setDraft({ ...draft, preset, ...range })
  }

  function changePage(nextPage: number) {
    setPage(nextPage)
    syncUrl(tab, applied, nextPage)
  }

  function changeSort(nextSort: typeof sort) {
    const nextDirection = sort === nextSort && direction === 'asc' ? 'desc' : 'asc'
    setSort(nextSort)
    setDirection(nextDirection)
    setPage(1)
    syncUrl(tab, applied)
  }

  const exportParams = makeParams(false)
  const exportReport = tab === 'usage' ? 'usage' : tab === 'outcomes' ? 'outcomes' : 'teachers'

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-amber-700 dark:text-amber-300">School insights</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Reports and safety</h1>
          {generatedAt ? <p className="mt-2 text-sm text-slate-500">Updated <time dateTime={generatedAt}>{new Date(generatedAt).toLocaleString()}</time></p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setRefreshing(true); void loadReport(true) }} disabled={loading} className="min-h-[44px] rounded-lg border border-slate-300 px-4 font-medium hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800">
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          <div className="relative">
            <button type="button" aria-expanded={exportOpen} onClick={() => setExportOpen((open) => !open)} className="min-h-[44px] rounded-lg bg-amber-600 px-4 font-semibold text-white hover:bg-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
              Export
            </button>
            {exportOpen ? (
              <div role="menu" className="absolute right-0 z-10 mt-2 min-w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                <a role="menuitem" className="flex min-h-[44px] items-center rounded-lg px-3 text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800" href={`/api/school/export?report=${exportReport}&format=csv&${exportParams.toString()}`}>Download CSV</a>
                {tab === 'outcomes' ? <a role="menuitem" className="flex min-h-[44px] items-center rounded-lg px-3 text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800" href={`/api/school/export?report=students&format=csv&${exportParams.toString()}`}>Export students CSV</a> : null}
                <button role="menuitem" type="button" onClick={() => {
                  setExportOpen(false)
                  const params = new URLSearchParams(exportParams)
                  params.set('report', exportReport)
                  window.open(`/school/reports/print?${params.toString()}`, '_blank', 'noopener,noreferrer')
                }} className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800">Download PDF</button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div role="tablist" aria-label="School reports" className="flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`report-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls="report-tab-panel"
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => changeTab(item.id)}
            onKeyDown={onTabKeyDown}
            className={`min-h-[44px] whitespace-nowrap border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${tab === item.id ? 'border-amber-600 text-amber-800 dark:text-amber-300' : 'border-transparent text-slate-600 dark:text-slate-300'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section aria-label="Report filters" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-7 dark:border-slate-800 dark:bg-slate-900">
        <label className="text-sm font-medium">Date range
          <select value={draft.preset} onChange={(event) => changePreset(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
            {academicYearRange ? <option value="academic-year">Academic year</option> : null}
            <option value="custom">Custom</option>
          </select>
        </label>
        <label className="text-sm font-medium">From
          <input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value, preset: 'custom' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label className="text-sm font-medium">To
          <input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value, preset: 'custom' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label className="text-sm font-medium">Grade
          <select value={draft.grade} onChange={(event) => setDraft({ ...draft, grade: event.target.value, sectionId: '' })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <option value="">All grades</option>
            {Array.from(new Set(sections.map((section) => section.grade))).map((grade) => <option key={grade} value={grade}>Grade {grade}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Section
          <select value={draft.sectionId} onChange={(event) => setDraft({ ...draft, sectionId: event.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <option value="">All sections</option>
            {sections.filter((section) => !draft.grade || section.grade === draft.grade).map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Subject
          <select value={draft.subjectId} onChange={(event) => setDraft({ ...draft, subjectId: event.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <option value="">All subjects</option>
            {subjects.filter((subject) => !draft.grade || subject.grade === draft.grade).map((subject) => <option key={`${subject.grade}-${subject.id}`} value={subject.id}>{subject.id}</option>)}
          </select>
        </label>
        <button type="button" onClick={applyFilters} className="min-h-[44px] self-end rounded-lg bg-slate-900 px-4 font-semibold text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-blue-700 dark:hover:bg-blue-600">Apply</button>
      </section>

      <section id="report-tab-panel" role="tabpanel" aria-labelledby={`report-tab-${tab}`}>
        {error ? (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-5 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
            <p>{error}</p><button type="button" onClick={() => void loadReport()} className="mt-3 min-h-[44px] rounded-lg border border-red-700 px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600">Retry</button>
          </div>
        ) : loading || !data ? <SkeletonBlock variant="chart" count={3} /> : (
          tab === 'usage'
            ? <UsagePanel data={data as UsageData} />
            : tab === 'outcomes'
              ? <OutcomesPanel data={data as OutcomesData} search={search} setSearch={setSearch} sort={sort} onSort={changeSort} page={page} onPage={changePage} />
              : <TeachersPanel data={data as TeachersData} />
        )}
      </section>
    </div>
  )
}

function MetricCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-sm text-slate-600 dark:text-slate-300">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      {note ? <p className="mt-1 text-xs text-slate-500">{note}</p> : null}
    </div>
  )
}

function UsagePanel({ data }: { data: UsageData }) {
  const [dailyTable, setDailyTable] = useState(false)
  const [gradeTable, setGradeTable] = useState(false)
  const [subjectTable, setSubjectTable] = useState(false)
  const summary = data.summary
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Active students" value={`${summary.activeStudents} / ${summary.totalStudents}`} note={`${summary.activeStudentPercent}% of roster`} />
        <MetricCard label="Research queries" value={String(summary.researchQueries)} />
        <MetricCard label="Practice activity" value={`${summary.practiceTestsGenerated} tests · ${summary.practiceAttemptsCompleted} attempts`} />
        <MetricCard label="Class assignments" value={`${summary.classAssignmentsSubmitted} / ${summary.classAssignmentsAssigned}`} note={`${summary.classAssignmentCompletionPercent}% submitted`} />
        <MetricCard label="Self-assignments created" value={String(summary.selfAssignmentsCreated)} />
        <MetricCard label="Student sessions" value={String(summary.sessions)} note={`${summary.averageSessionMinutes} min average`} />
      </div>
      <ChartCard title="Daily activity" summary={`${data.daily.length} days; ${data.daily.reduce((sum, day) => sum + day.research + day.practice + day.assignments + day.sessions, 0)} activity events.`} table={dailyTable} onToggle={() => setDailyTable(!dailyTable)}>
        {dailyTable ? <DailyTable rows={data.daily} /> : (
          <div aria-hidden="true" className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" interval="preserveStartEnd" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} width={32} tick={{ fontSize: 11 }} /><Tooltip />
                <Line type="monotone" dataKey="research" stroke="#b45309" name="Research" /><Line type="monotone" dataKey="practice" stroke="#2563eb" name="Practice" /><Line type="monotone" dataKey="assignments" stroke="#15803d" name="Assignments" /><Line type="monotone" dataKey="sessions" stroke="#7c3aed" name="Sessions" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Activity by grade and section" summary={`${data.byGradeSection.length} grade/section groups.`} table={gradeTable} onToggle={() => setGradeTable(!gradeTable)}>
          {gradeTable ? <GradeSectionTable rows={data.byGradeSection} /> : (
            <div aria-hidden="true" className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.byGradeSection} margin={{ left: 0, right: 8, top: 8, bottom: 28 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="section" tickFormatter={(_, index) => `${data.byGradeSection[index]?.grade}-${data.byGradeSection[index]?.section}`} interval="preserveStartEnd" tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} width={32} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="activityCount" fill="#d97706" name="Activities" /></BarChart></ResponsiveContainer>
            </div>
          )}
        </ChartCard>
        <ChartCard title="Activity by subject" summary={`${data.bySubject.length} subjects with activity.`} table={subjectTable} onToggle={() => setSubjectTable(!subjectTable)}>
          {subjectTable ? <SubjectTable rows={data.bySubject} /> : (
            <div aria-hidden="true" className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={data.bySubject} margin={{ left: 0, right: 8, top: 8, bottom: 28 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="subject" interval="preserveStartEnd" tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} width={32} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="activityCount" fill="#2563eb" name="Activities" /></BarChart></ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Inactive students</h2>
        {data.inactiveStudents.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{data.inactiveStudents.map((student) => <div key={student.id} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><strong>{student.name}</strong><p className="text-sm text-slate-600 dark:text-slate-300">Grade {student.grade}, section {student.section} · Last active {formatDate(student.lastActive)}</p></div>)}</div> : <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">No inactive students in this period.</p>}
      </section>
    </div>
  )
}

function ChartCard({ title, summary, table, onToggle, children }: { title: string; summary: string; table: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{title}</h2><button type="button" onClick={onToggle} className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700">{table ? 'View chart' : 'View as table'}</button></div>
      <p className="sr-only">{summary}</p>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function DailyTable({ rows }: { rows: UsageData['daily'] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Date', 'Research', 'Practice', 'Assignments', 'Sessions'].map((cell) => <th key={cell} className="p-2">{cell}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.date} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{row.date}</td><td className="p-2">{row.research}</td><td className="p-2">{row.practice}</td><td className="p-2">{row.assignments}</td><td className="p-2">{row.sessions}</td></tr>)}</tbody></table></div>
}

function GradeSectionTable({ rows }: { rows: UsageData['byGradeSection'] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Grade', 'Section', 'Activity', 'Active students'].map((cell) => <th key={cell} className="p-2">{cell}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={`${row.grade}-${row.section}`} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{row.grade}</td><td className="p-2">{row.section}</td><td className="p-2">{row.activityCount}</td><td className="p-2">{row.activeStudents}</td></tr>)}</tbody></table></div>
}

function SubjectTable({ rows }: { rows: UsageData['bySubject'] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Subject</th><th className="p-2">Activity</th><th className="p-2">Active students</th></tr></thead><tbody>{rows.map((row) => <tr key={row.subject} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{row.subject}</td><td className="p-2">{row.activityCount}</td><td className="p-2">{row.activeStudents}</td></tr>)}</tbody></table></div>
}

function OutcomesPanel({ data, search, setSearch, sort, onSort, page, onPage }: { data: OutcomesData; search: string; setSearch: (value: string) => void; sort: 'name' | 'grade' | 'lastActive' | 'practiceAverage'; onSort: (value: 'name' | 'grade' | 'lastActive' | 'practiceAverage') => void; page: number; onPage: (value: number) => void }) {
  const [gradeTable, setGradeTable] = useState(false)
  const totalPages = Math.max(1, Math.ceil(data.studentTotal / data.pageSize))
  const totalBands = data.averagePracticeByGrade.reduce((acc, row) => ({
    below50: acc.below50 + row.below50,
    from50To74: acc.from50To74 + row.from50To74,
    atLeast75: acc.atLeast75 + row.atLeast75,
  }), { below50: 0, from50To74: 0, atLeast75: 0 })
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Average practice score" value={pct(data.overallPracticeAveragePercent)} />
        <MetricCard label="Class assignment average" value={pct(data.classAssignmentAveragePercent)} />
        <MetricCard label="Self-assignment average" value={pct(data.selfAssignmentAveragePercent)} />
        <MetricCard label="Students in roster" value={String(data.studentTotal)} />
      </div>
      <ChartCard title="Practice average by grade" summary={`${data.averagePracticeByGrade.map((row) => `Grade ${row.grade}: ${pct(row.averagePercent)} from ${row.attempts} attempts`).join('. ')}.`} table={gradeTable} onToggle={() => setGradeTable(!gradeTable)}>
        {gradeTable ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Grade', 'Average', 'Attempts', 'Below 50%', '50–74%', '75% and above'].map((label) => <th key={label} className="p-2">{label}</th>)}</tr></thead><tbody>{data.averagePracticeByGrade.map((row) => <tr key={row.grade} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{row.grade}</td><td className="p-2">{pct(row.averagePercent)}</td><td className="p-2">{row.attempts}</td><td className="p-2">{row.below50}</td><td className="p-2">{row.from50To74}</td><td className="p-2">{row.atLeast75}</td></tr>)}</tbody></table></div> : <div aria-hidden="true" className="h-56 w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.averagePracticeByGrade} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="grade" tick={{ fontSize: 11 }} /><YAxis domain={[0, 100]} width={36} tick={{ fontSize: 11 }} /><Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Average']} /><Bar dataKey="averagePercent" fill="#d97706" name="Average practice score" /></BarChart></ResponsiveContainer></div>}
      </ChartCard>
      <p className="text-sm text-slate-700 dark:text-slate-300">Score bands: below 50%: {totalBands.below50}; 50–74%: {totalBands.from50To74}; 75% and above: {totalBands.atLeast75}. Labels and counts are shown; colour is not the only signal.</p>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Students</h2><label className="text-sm font-medium">Search students<input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') onPage(1) }} placeholder="Name or admission number" className="ml-2 min-h-[44px] max-w-xs rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" /></label></div>
        <div className="mt-3 hidden overflow-x-auto md:block"><table className="w-full text-left text-sm"><thead><tr>{[
          ['name', 'Student'], ['grade', 'Grade'], ['lastActive', 'Last active'], ['practiceAverage', 'Practice average'],
        ].map(([key, label]) => <th key={key} className="p-2"><button type="button" onClick={() => onSort(key as typeof sort)} className="min-h-[44px] font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">{label}</button></th>)}<th className="p-2">Research</th><th className="p-2">Practice attempts</th><th className="p-2">Class assignments</th></tr></thead><tbody>{data.students.map((student) => <tr key={student.id} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{student.name}<span className="block text-xs text-slate-500">{student.admissionNo ?? 'No admission number'}</span></td><td className="p-2">{student.grade} · {student.section}</td><td className="p-2">{formatDate(student.lastActive)}</td><td className="p-2">{pct(student.averagePracticePercent)}</td><td className="p-2">{student.researchQueries}</td><td className="p-2">{student.practiceAttempts}</td><td className="p-2">{student.classAssignmentsSubmitted} / {student.classAssignmentsAssigned}</td></tr>)}</tbody></table></div>
        <div className="mt-3 grid gap-2 md:hidden">{data.students.map((student) => <article key={student.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><h3 className="font-semibold">{student.name}</h3><p className="text-sm text-slate-500">{student.admissionNo ?? 'No admission number'} · Grade {student.grade}, {student.section}</p><dl className="mt-2 grid grid-cols-2 gap-2 text-sm"><div><dt className="text-slate-500">Last active</dt><dd>{formatDate(student.lastActive)}</dd></div><div><dt className="text-slate-500">Practice average</dt><dd>{pct(student.averagePracticePercent)}</dd></div><div><dt className="text-slate-500">Research queries</dt><dd>{student.researchQueries}</dd></div><div><dt className="text-slate-500">Practice attempts</dt><dd>{student.practiceAttempts}</dd></div><div><dt className="text-slate-500">Class assignments</dt><dd>{student.classAssignmentsSubmitted} / {student.classAssignmentsAssigned}</dd></div></dl></article>)}</div>
        {!data.students.length ? <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No activity in this period.</p> : null}
        <div className="mt-4 flex items-center justify-between gap-3"><p className="text-sm">Page {page} of {totalPages}</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-50 dark:border-slate-700">Previous</button><button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-50 dark:border-slate-700">Next</button></div></div>
      </section>
      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"><h2 className="text-lg font-semibold">Needs attention</h2>{data.needsAttention.length ? <ul className="mt-2 grid gap-2 sm:grid-cols-2">{data.needsAttention.map((student) => <li key={student.id} className="rounded-lg bg-white/70 p-3 dark:bg-slate-900/60"><strong>{student.name}</strong><p className="text-sm">Grade {student.grade}, {student.section} · Practice {pct(student.averagePracticePercent)} · Last active {formatDate(student.lastActive)}</p></li>)}</ul> : <p className="mt-2 text-sm">No students currently meet the needs-attention criteria.</p>}</section>
    </div>
  )
}

function TeachersPanel({ data }: { data: TeachersData }) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><h2 className="text-lg font-semibold">Approved teachers</h2>{data.teachers.length ? <><div className="mt-3 hidden overflow-x-auto md:block"><table className="w-full text-left text-sm"><thead><tr>{['Teacher', 'Classes', 'Assignments', 'Published', 'Submission rate', 'Pending review', 'Average review time'].map((label) => <th key={label} className="p-2">{label}</th>)}</tr></thead><tbody>{data.teachers.map((teacher) => <tr key={teacher.teacherId} className="border-t border-slate-200 dark:border-slate-700"><td className="p-2">{teacher.name}<span className="block text-xs text-slate-500">{teacher.email}</span></td><td className="p-2">{teacher.classes}</td><td className="p-2">{teacher.assignmentsCreated}</td><td className="p-2">{teacher.published}</td><td className="p-2">{pct(teacher.submissionRate)}</td><td className="p-2">{teacher.pendingReview}</td><td className="p-2">{teacher.averageReviewHours == null ? '—' : `${teacher.averageReviewHours.toFixed(1)} hours`}</td></tr>)}</tbody></table></div><div className="mt-3 grid gap-2 md:hidden">{data.teachers.map((teacher) => <article key={teacher.teacherId} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><h3 className="font-semibold">{teacher.name}</h3><p className="text-sm text-slate-500">{teacher.email}</p><p className="mt-2 text-sm">{teacher.classes} classes · {teacher.assignmentsCreated} assignments · {pct(teacher.submissionRate)} submitted · {teacher.pendingReview} pending review</p></article>)}</div></> : <p className="mt-3 text-sm text-slate-600">No approved teachers in this period.</p>}</section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><h2 className="text-lg font-semibold">Class assignments</h2>{data.assignments.length ? <div className="mt-3 grid gap-2">{data.assignments.map((assignment) => <article key={assignment.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{assignment.topic}</h3><span className="text-sm text-slate-500">Due {new Date(assignment.dueDate).toLocaleDateString()}</span></div><p className="text-sm text-slate-600 dark:text-slate-300">{assignment.className} · {assignment.subject} · {assignment.teacher}</p><p className="mt-2 text-sm">Assigned {assignment.assigned} · Submitted {assignment.submitted} · Reviewed {assignment.reviewed} · Released {assignment.released} · Overdue {assignment.overdue}</p></article>)}</div> : <p className="mt-3 text-sm text-slate-600">No activity in this period.</p>}</section>
    </div>
  )
}
