'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { SkeletonBlock } from '@/components/shared/loaders'
import { SchoolBadge } from '@/components/school/SchoolBadge'

interface SchoolProfile {
  name: string
  schoolCode: string
  logoUrl: string | null
  effectiveStatus: { status: string; expiredByDate: boolean }
  licence: {
    plan: string
    startsAt: string
    endsAt: string | null
    trialEndsAt: string | null
    maxStudents: number
  } | null
}

interface SchoolSummary {
  seatsUsed: number
  maxStudents: number
  teachers: number
  pendingTeachers: number
  students: number
  classesWithoutTeacher: number
  checklist: Record<string, boolean>
}

interface ReportHighlights {
  activeStudentPercent: number
  averagePracticePercent: number | null
  classAssignmentCompletionPercent: number
  newFlags: number
}

const CHECKLIST = [
  ['profile', 'School profile', '/school/setup#profile'],
  ['logo', 'School logo', '/school/setup#profile'],
  ['academicYear', 'Academic year', '/school/setup#year'],
  ['gradeSubjects', 'Grades and subjects', '/school/setup#subjects'],
  ['sections', 'Sections', '/school/setup#sections'],
  ['classesGenerated', 'Classes generated', '/school/setup#classes'],
  ['teachersLinked', 'Teachers linked', '/school/teachers'],
  ['classesAssigned', 'Classes assigned', '/school/setup#classes'],
  ['invitesCreated', 'Invites created', '/school/invites'],
] as const

export default function SchoolDashboardPage() {
  const [profile, setProfile] = useState<SchoolProfile | null>(null)
  const [summary, setSummary] = useState<SchoolSummary | null>(null)
  const [error, setError] = useState('')
  const [highlights, setHighlights] = useState<ReportHighlights | null>(null)
  const [highlightsError, setHighlightsError] = useState('')
  const [welcomeCode, setWelcomeCode] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/school/me', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Unable to load school profile')
        if (!active) return
        setProfile(data.school)
        if (new URLSearchParams(window.location.search).get('welcome') === '1') {
          const welcomeKey = `sa-school-welcome-${data.school.schoolCode}`
          try {
            if (!window.localStorage.getItem(welcomeKey)) setWelcomeCode(data.school.schoolCode)
            window.localStorage.setItem(welcomeKey, 'shown')
          } catch {
            setWelcomeCode(data.school.schoolCode)
          }
          window.history.replaceState(null, '', '/school/dashboard')
        }
        return fetch('/api/school/summary', { cache: 'no-store' })
      })
      .then(async (response) => {
        if (!response) return
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Unable to load school summary')
        if (active) setSummary(data)
        void Promise.all([
          fetch('/api/school/reports/usage?range=30', { cache: 'no-store' }),
          fetch('/api/school/reports/outcomes?range=30', { cache: 'no-store' }),
          fetch('/api/school/safety?range=30', { cache: 'no-store' }),
        ]).then(async ([usageResponse, outcomesResponse, safetyResponse]) => {
          const [usage, outcomes, safety] = await Promise.all([
            usageResponse.json(),
            outcomesResponse.json(),
            safetyResponse.json(),
          ])
          const failed = [usageResponse, outcomesResponse, safetyResponse].find((item) => !item.ok)
          if (failed) throw new Error(usage.error ?? outcomes.error ?? safety.error ?? 'Unable to load report highlights')
          if (active) setHighlights({
            activeStudentPercent: usage.data.summary.activeStudentPercent,
            averagePracticePercent: outcomes.data.overallPracticeAveragePercent,
            classAssignmentCompletionPercent: usage.data.summary.classAssignmentCompletionPercent,
            newFlags: safety.data.newLast30Days,
          })
        }).catch((cause: unknown) => {
          if (active) setHighlightsError(cause instanceof Error ? cause.message : 'Unable to load report highlights')
        })
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load school profile')
      })
    return () => { active = false }
  }, [])

  if (error) return <p role="alert" className="m-6 rounded-lg bg-red-50 p-4 text-red-800">{error}</p>
  if (!profile || !summary) {
    return <div className="mx-auto max-w-5xl space-y-5 p-6"><SkeletonBlock variant="text" count={2} /><SkeletonBlock variant="card" count={2} /></div>
  }

  const endDate = profile.licence?.plan === 'TRIAL'
    ? profile.licence.trialEndsAt
    : profile.licence?.endsAt

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      {welcomeCode ? <WelcomeSchoolCard schoolCode={welcomeCode} /> : null}
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <SchoolBadge name={profile.name} logoUrl={profile.logoUrl} size={64} />
        <div>
          <p className="text-sm text-slate-500">School dashboard</p>
          <h1 className="text-2xl font-bold">{profile.name}</h1>
        </div>
        <span className="ml-auto rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-200">
          {profile.effectiveStatus.status}{profile.effectiveStatus.expiredByDate ? ' · expired by date' : ''}
        </span>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-medium text-slate-500">Licence plan</h2>
          <p className="mt-2 text-xl font-bold">{profile.licence?.plan ?? 'Not configured'}</p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {endDate ? `Ends ${new Date(endDate).toLocaleDateString()}` : 'No end date'}
          </p>
        </div>
        {[
          ['Student seats', `${summary.seatsUsed} / ${summary.maxStudents}`],
          ['Teachers', String(summary.teachers)],
          ['Pending teacher requests', String(summary.pendingTeachers)],
          ['Students', String(summary.students)],
          ['Classes without a teacher', String(summary.classesWithoutTeacher)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-medium text-slate-500">{label}</h2>
            <p className="mt-2 text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Last 30 days</h2>
        {highlightsError ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-100">{highlightsError}</p> : null}
        {highlights ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Active students', `${highlights.activeStudentPercent}%`, '/school/reports?tab=usage'],
              ['Average practice score', highlights.averagePracticePercent == null ? '—' : `${highlights.averagePracticePercent.toFixed(1)}%`, '/school/reports?tab=outcomes'],
              ['Class assignment completion', `${highlights.classAssignmentCompletionPercent}%`, '/school/reports?tab=usage'],
              ['Flags to review', String(highlights.newFlags), '/school/safety'],
            ].map(([label, value, href]) => (
              <Link key={label} href={href} className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-800 dark:bg-slate-900">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="mt-2 block text-2xl font-bold">{value}</span>
              </Link>
            ))}
          </div>
        ) : !highlightsError ? <SkeletonBlock variant="metric" count={4} /> : null}
      </section>
      <section id="setup-checklist" className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Setup checklist</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
          {CHECKLIST.map(([key, label, href]) => (
            <li key={key}>
              <Link href={href} className="flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800">
                <span aria-hidden="true" className={summary.checklist[key] ? 'text-emerald-700' : 'text-slate-400'}>
                  {summary.checklist[key] ? '✓' : '○'}
                </span>
                <span>{label}</span>
                <span className="sr-only">{summary.checklist[key] ? 'complete' : 'not complete'}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function WelcomeSchoolCard({ schoolCode }: { schoolCode: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(schoolCode)
      setCopied(true)
      setError('')
    } catch {
      setError('Could not copy the code. Select and copy it manually.')
    }
  }

  return (
    <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950/30">
      <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-100">Your school is ready</h2>
      <p className="mt-2 text-sm text-emerald-900 dark:text-emerald-200">Your school code is <strong className="font-mono text-lg">{schoolCode}</strong></p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void copyCode()} className="min-h-[44px] rounded-lg bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2">{copied ? 'Copied' : 'Copy'}</button>
        <Link href="/school/dashboard#setup-checklist" className="inline-flex min-h-[44px] items-center font-semibold text-emerald-900 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 dark:text-emerald-200">Open setup checklist</Link>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
    </section>
  )
}
