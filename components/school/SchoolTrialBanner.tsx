'use client'

import { useState } from 'react'

type Props = {
  schoolName: string
  trialEndsAt: string | null
  seatsUsed: number
  seatCap: number
}

function daysRemaining(endDate: string | null): number {
  if (!endDate) return 0
  const end = new Date(endDate)
  const today = new Date()
  const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.max(0, Math.round((endDay - todayDay) / 86400000))
}

export function SchoolTrialBanner({ schoolName, trialEndsAt, seatsUsed, seatCap }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [studentCount, setStudentCount] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const daysLeft = daysRemaining(trialEndsAt)
  const expired = !trialEndsAt || new Date(trialEndsAt).getTime() <= Date.now()

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/school/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, studentCount, message }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error ?? 'Unable to send your request. Please try again.')
        return
      }
      setSubmitted(true)
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <section aria-label="School trial status" className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 ${expired ? 'bg-red-100 text-red-950' : 'bg-amber-100 text-amber-950'}`}>
        <div>
          <p className="text-sm font-semibold" role={expired ? 'alert' : 'status'}>
            {expired
              ? 'Your trial has ended. Student and teacher access is paused until a licence is activated.'
              : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in your trial`}
          </p>
          <p className="mt-1 text-xs font-medium">Student seats: {seatsUsed} / {seatCap} used</p>
        </div>
        <button type="button" onClick={() => { setDialogOpen(true); setSubmitted(false); setError('') }} className={`min-h-[44px] shrink-0 rounded-lg px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${expired ? 'bg-red-800 text-white hover:bg-red-900 focus-visible:ring-red-800' : 'bg-amber-800 text-white hover:bg-amber-900 focus-visible:ring-amber-800'}`}>
          Contact sales
        </button>
      </section>
      {dialogOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="school-sales-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 text-slate-950 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="school-sales-title" className="text-xl font-bold">Talk to sales</h2>
                <p className="mt-1 text-sm text-slate-700">We’ll follow up with {schoolName} about a school licence.</p>
              </div>
              <button type="button" aria-label="Close dialog" onClick={() => setDialogOpen(false)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700">×</button>
            </div>
            {submitted ? (
              <p role="status" aria-live="polite" className="mt-6 rounded-xl bg-green-50 p-4 font-medium text-green-900">Thanks. Our team will be in touch.</p>
            ) : (
              <form onSubmit={submit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="trial-lead-phone" className="mb-1 block text-sm font-semibold">Phone <span className="font-normal">(optional)</span></label>
                  <input id="trial-lead-phone" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700" />
                </div>
                <div>
                  <label htmlFor="trial-lead-count" className="mb-1 block text-sm font-semibold">Approximate students <span className="font-normal">(optional)</span></label>
                  <input id="trial-lead-count" type="number" min={1} max={1000000} value={studentCount} onChange={(event) => setStudentCount(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700" />
                </div>
                <div>
                  <label htmlFor="trial-lead-message" className="mb-1 block text-sm font-semibold">Message <span className="font-normal">(optional)</span></label>
                  <textarea id="trial-lead-message" rows={4} maxLength={5000} value={message} onChange={(event) => setMessage(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700" />
                </div>
                {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
                <button type="submit" disabled={loading} className="min-h-[44px] rounded-lg bg-amber-800 px-5 font-semibold text-white hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800 focus-visible:ring-offset-2 disabled:opacity-60">{loading ? 'Sending...' : 'Send request'}</button>
              </form>
            )}
          </section>
        </div>
      ) : null}
    </>
  )
}
