'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

export default function JoinCodePage() {
  const router = useRouter()
  const [schoolCode, setSchoolCode] = useState('')
  const [role, setRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams({ code: schoolCode.trim().toUpperCase(), role })
    router.push(`/join/start?${params.toString()}`)
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4 py-10">
      <section className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-8">
        <header>
          <h1 className="text-2xl font-bold">Join your school</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Enter your school code and choose how you are joining.</p>
        </header>
        <form className="space-y-5" onSubmit={submit}>
          <div>
            <label htmlFor="school-code" className="mb-1.5 block text-sm font-medium">School code</label>
            <input id="school-code" value={schoolCode} onChange={(event) => setSchoolCode(event.target.value.toUpperCase())} required autoComplete="off" className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-800" />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Join as</legend>
            <label className="flex min-h-[44px] items-center gap-3"><input type="radio" name="role" value="STUDENT" checked={role === 'STUDENT'} onChange={() => setRole('STUDENT')} /> Student</label>
            <label className="flex min-h-[44px] items-center gap-3"><input type="radio" name="role" value="TEACHER" checked={role === 'TEACHER'} onChange={() => setRole('TEACHER')} /> Teacher</label>
          </fieldset>
          <button type="submit" className="min-h-[44px] w-full rounded-xl bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Continue</button>
        </form>
      </section>
    </main>
  )
}
