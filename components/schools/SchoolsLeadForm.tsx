'use client'

import { useState } from 'react'
import { InlineSpinner } from '@/components/shared/loaders'

type LeadFields = {
  schoolName: string
  contactName: string
  email: string
  phone: string
  studentCount: string
  message: string
}

const emptyFields: LeadFields = {
  schoolName: '',
  contactName: '',
  email: '',
  phone: '',
  studentCount: '',
  message: '',
}

export function SchoolsLeadForm() {
  const [fields, setFields] = useState(emptyFields)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [startedAt] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  function update(field: keyof LeadFields, value: string) {
    setFields((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrors({})
    setLoading(true)
    try {
      const formData = new FormData(event.currentTarget)
      const response = await fetch('/api/schools/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...fields,
          honeypot: String(formData.get('honeypot') ?? ''),
          formStartedAt: startedAt,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        setErrors(result.errors ?? { form: result.error ?? 'Could not send your message. Please try again.' })
        return
      }
      setSuccess(true)
    } catch {
      setErrors({ form: 'Network error. Please try again.' })
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return <p role="status" aria-live="polite" className="rounded-2xl border border-green-300 bg-green-50 p-6 font-semibold text-green-900">Thanks for reaching out. Our team will be in touch.</p>
  }

  const inputClass = 'min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3 text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700'
  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-7" noValidate>
      <div>
        <label htmlFor="lead-school-name" className="mb-1 block text-sm font-semibold">School name</label>
        <input id="lead-school-name" value={fields.schoolName} onChange={(event) => update('schoolName', event.target.value)} required maxLength={150} className={inputClass} aria-describedby={errors.schoolName ? 'lead-school-error' : undefined} />
        {errors.schoolName ? <p id="lead-school-error" role="alert" className="mt-1 text-sm text-red-700">{errors.schoolName}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="lead-contact-name" className="mb-1 block text-sm font-semibold">Contact name</label>
          <input id="lead-contact-name" value={fields.contactName} onChange={(event) => update('contactName', event.target.value)} required maxLength={100} className={inputClass} aria-describedby={errors.contactName ? 'lead-contact-error' : undefined} />
          {errors.contactName ? <p id="lead-contact-error" role="alert" className="mt-1 text-sm text-red-700">{errors.contactName}</p> : null}
        </div>
        <div>
          <label htmlFor="lead-email" className="mb-1 block text-sm font-semibold">Email</label>
          <input id="lead-email" type="email" autoComplete="email" value={fields.email} onChange={(event) => update('email', event.target.value)} required className={inputClass} aria-describedby={errors.email ? 'lead-email-error' : undefined} />
          {errors.email ? <p id="lead-email-error" role="alert" className="mt-1 text-sm text-red-700">{errors.email}</p> : null}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="lead-phone" className="mb-1 block text-sm font-semibold">Phone <span className="font-normal text-amber-700">(optional)</span></label>
          <input id="lead-phone" type="tel" autoComplete="tel" value={fields.phone} onChange={(event) => update('phone', event.target.value)} maxLength={20} className={inputClass} aria-describedby={errors.phone ? 'lead-phone-error' : undefined} />
          {errors.phone ? <p id="lead-phone-error" role="alert" className="mt-1 text-sm text-red-700">{errors.phone}</p> : null}
        </div>
        <div>
          <label htmlFor="lead-students" className="mb-1 block text-sm font-semibold">Approximate students <span className="font-normal text-amber-700">(optional)</span></label>
          <input id="lead-students" type="number" min={1} max={1000000} value={fields.studentCount} onChange={(event) => update('studentCount', event.target.value)} className={inputClass} aria-describedby={errors.studentCount ? 'lead-students-error' : undefined} />
          {errors.studentCount ? <p id="lead-students-error" role="alert" className="mt-1 text-sm text-red-700">{errors.studentCount}</p> : null}
        </div>
      </div>
      <div>
        <label htmlFor="lead-message" className="mb-1 block text-sm font-semibold">Message <span className="font-normal text-amber-700">(optional)</span></label>
        <textarea id="lead-message" rows={4} maxLength={5000} value={fields.message} onChange={(event) => update('message', event.target.value)} className={inputClass} aria-describedby={errors.message ? 'lead-message-error' : undefined} />
        {errors.message ? <p id="lead-message-error" role="alert" className="mt-1 text-sm text-red-700">{errors.message}</p> : null}
      </div>
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="lead-company">Leave this field empty</label>
        <input id="lead-company" name="honeypot" tabIndex={-1} autoComplete="off" />
      </div>
      {errors.form ? <p role="alert" className="text-sm text-red-700">{errors.form}</p> : null}
      <div aria-live="polite">
        <InlineSpinner type="submit" loading={loading} label="Send message" loadingLabel="Sending..." className="min-h-[48px] bg-amber-700 text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900" />
      </div>
    </form>
  )
}
