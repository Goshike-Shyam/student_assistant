'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { SkeletonBlock } from '@/components/shared/loaders'

interface SchoolRow {
  id: string
  name: string
  schoolCode: string
  status: string
  createdVia: string
  licence: {
    plan: string
    maxStudents: number
    endsAt: string | null
    trialEndsAt: string | null
  } | null
  seatsUsed: number
  effectiveStatus: { status: string; expiredByDate: boolean }
}

export default function AdminSchoolsPage() {
  const [schools, setSchools] = useState<SchoolRow[]>([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    const params = new URLSearchParams()
    if (search.trim()) params.set('search', search.trim())
    if (status) params.set('status', status)
    fetch(`/api/admin/schools?${params}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Failed to load schools')
        return data
      })
      .then((data) => {
        if (active) {
          setSchools(data.schools)
          setError('')
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Failed to load schools')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [search, status])

  return (
    <div className="min-h-full bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Schools</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Manage school accounts and licences.</p>
          </div>
          <Link href="/admin/schools/new" className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            Create school
          </Link>
        </div>

        <div className="mb-5 flex flex-wrap gap-3">
          <label className="relative min-w-[240px] flex-1">
            <span className="sr-only">Search schools by name or code</span>
            <Search size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or school code"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <label>
            <span className="sr-only">Filter by status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900">
              <option value="">All statuses</option>
              <option value="TRIAL">Trial</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRED">Expired</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </label>
        </div>

        {error ? <p role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-red-800">{error}</p> : null}
        {loading ? <SkeletonBlock variant="table" count={5} /> : schools.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <h2 className="font-semibold">No schools found</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Create a school or adjust the search filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[950px] text-left text-sm">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>{['Name', 'Code', 'Effective status', 'Plan', 'Seats', 'End date', 'Created via'].map((heading) => <th key={heading} scope="col" className="px-4 py-3">{heading}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {schools.map((school) => {
                  const end = school.licence?.plan === 'TRIAL' ? school.licence.trialEndsAt : school.licence?.endsAt
                  return (
                    <tr key={school.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-4"><Link className="font-semibold text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-cyan-300" href={`/admin/schools/${school.id}`}>{school.name}</Link></td>
                      <td className="px-4 py-4 font-mono">{school.schoolCode}</td>
                      <td className="px-4 py-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold dark:bg-slate-800">{school.effectiveStatus.status}</span>
                        {school.effectiveStatus.expiredByDate ? <span className="ml-2 text-xs text-amber-700">expired by date</span> : null}
                      </td>
                      <td className="px-4 py-4">{school.licence?.plan ?? '—'}</td>
                      <td className="px-4 py-4">{school.seatsUsed} / {school.licence?.maxStudents ?? 0}</td>
                      <td className="px-4 py-4">{end ? new Date(end).toLocaleDateString() : '—'}</td>
                      <td className="px-4 py-4">{school.createdVia}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
