'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { SkeletonBlock } from '@/components/shared/loaders'

interface SchoolProfile {
  name: string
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

  useEffect(() => {
    let active = true
    fetch('/api/school/me', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Unable to load school profile')
        if (!active) return
        setProfile(data.school)
        return fetch('/api/school/summary', { cache: 'no-store' })
      })
      .then(async (response) => {
        if (!response) return
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Unable to load school summary')
        if (active) setSummary(data)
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
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {profile.logoUrl ? (
          <img src={profile.logoUrl} alt={`${profile.name} logo`} width={64} height={64} className="h-16 w-16 rounded-xl object-cover" />
        ) : null}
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
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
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
