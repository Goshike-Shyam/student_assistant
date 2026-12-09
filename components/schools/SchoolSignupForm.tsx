'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { InlineSpinner } from '@/components/shared/loaders'
import { PasswordInput } from '@/components/shared/PasswordInput'
import { CONSENT_TEXT, SCHOOL_BOARDS } from '@/lib/school-config'

type SignupFields = {
  schoolName: string
  city: string
  boards: string[]
  adminName: string
  email: string
  password: string
  confirmPassword: string
  consent: boolean
}

const initialFields: SignupFields = {
  schoolName: '',
  city: '',
  boards: [],
  adminName: '',
  email: '',
  password: '',
  confirmPassword: '',
  consent: false,
}

export function SchoolSignupForm() {
  const router = useRouter()
  const [fields, setFields] = useState(initialFields)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [startedAt] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)

  function update<K extends keyof SignupFields>(field: K, value: SignupFields[K]) {
    setFields((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
  }

  function toggleBoard(board: string) {
    update('boards', fields.boards.includes(board)
      ? fields.boards.filter((value) => value !== board)
      : [...fields.boards, board])
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    if (fields.schoolName.trim().length < 2) nextErrors.schoolName = 'Enter a school name with at least 2 characters.'
    if (!fields.boards.length) nextErrors.boards = 'Choose at least one board.'
    if (fields.adminName.trim().length < 2) nextErrors.adminName = 'Enter your name with at least 2 characters.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) nextErrors.email = 'Enter a valid email address.'
    if (fields.password.length < 8 || !/[A-Za-z]/.test(fields.password) || !/\d/.test(fields.password)) {
      nextErrors.password = 'Use at least 8 characters with at least one letter and one number.'
    }
    if (fields.confirmPassword !== fields.password) nextErrors.confirmPassword = 'Passwords do not match.'
    if (!fields.consent) nextErrors.consent = 'Consent is required to register this school.'
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors)
      return
    }

    setErrors({})
    setLoading(true)
    try {
      const formData = new FormData(event.currentTarget)
      const response = await fetch('/api/schools/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolName: fields.schoolName,
          city: fields.city,
          boards: fields.boards,
          adminName: fields.adminName,
          email: fields.email,
          password: fields.password,
          consent: fields.consent,
          honeypot: String(formData.get('honeypot') ?? ''),
          formStartedAt: startedAt,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        setErrors(result.errors ?? { form: result.error ?? 'Could not submit registration. Please try again.' })
        return
      }
      router.push('/schools/start/sent')
    } catch {
      setErrors({ form: 'Network error. Please try again.' })
    } finally {
      setLoading(false)
    }
  }

  const inputClass = 'min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3 text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700'
  const fieldError = (key: string) => errors[key]

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-8">
      <div>
        <label htmlFor="signup-school-name" className="mb-1 block text-sm font-semibold">School name</label>
        <input id="signup-school-name" required maxLength={150} value={fields.schoolName} onChange={(event) => update('schoolName', event.target.value)} className={inputClass} aria-describedby={fieldError('schoolName') ? 'signup-school-error' : undefined} />
        {fieldError('schoolName') ? <p id="signup-school-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('schoolName')}</p> : null}
      </div>
      <div>
        <label htmlFor="signup-city" className="mb-1 block text-sm font-semibold">City <span className="font-normal text-amber-700">(optional)</span></label>
        <input id="signup-city" maxLength={100} value={fields.city} onChange={(event) => update('city', event.target.value)} className={inputClass} aria-describedby={fieldError('city') ? 'signup-city-error' : undefined} />
        {fieldError('city') ? <p id="signup-city-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('city')}</p> : null}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Curriculum boards</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SCHOOL_BOARDS.map((board) => (
            <label key={board} className="flex min-h-[44px] items-center gap-3 rounded-lg border border-amber-100 px-3 text-sm">
              <input type="checkbox" checked={fields.boards.includes(board)} onChange={() => toggleBoard(board)} className="h-4 w-4 accent-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700" />
              {board.replace('_', ' ')}
            </label>
          ))}
        </div>
        {fieldError('boards') ? <p role="alert" className="mt-1 text-sm text-red-700">{fieldError('boards')}</p> : null}
      </fieldset>
      <div>
        <label htmlFor="signup-admin-name" className="mb-1 block text-sm font-semibold">School administrator name</label>
        <input id="signup-admin-name" autoComplete="name" required maxLength={100} value={fields.adminName} onChange={(event) => update('adminName', event.target.value)} className={inputClass} aria-describedby={fieldError('adminName') ? 'signup-admin-error' : undefined} />
        {fieldError('adminName') ? <p id="signup-admin-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('adminName')}</p> : null}
      </div>
      <div>
        <label htmlFor="signup-email" className="mb-1 block text-sm font-semibold">Administrator email</label>
        <input id="signup-email" type="email" autoComplete="email" required maxLength={255} value={fields.email} onChange={(event) => update('email', event.target.value)} className={inputClass} aria-describedby={fieldError('email') ? 'signup-email-error' : undefined} />
        {fieldError('email') ? <p id="signup-email-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('email')}</p> : null}
      </div>
      <div>
        <label htmlFor="signup-password" className="mb-1 block text-sm font-semibold">Password</label>
        <PasswordInput id="signup-password" required autoComplete="new-password" value={fields.password} onChange={(event) => update('password', event.target.value)} className={inputClass} aria-describedby={fieldError('password') ? 'signup-password-error' : undefined} />
        <p className="mt-1 text-xs text-amber-800">At least 8 characters with a letter and a number.</p>
        {fieldError('password') ? <p id="signup-password-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('password')}</p> : null}
      </div>
      <div>
        <label htmlFor="signup-confirm-password" className="mb-1 block text-sm font-semibold">Confirm password</label>
        <PasswordInput id="signup-confirm-password" required autoComplete="new-password" value={fields.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} className={inputClass} aria-describedby={fieldError('confirmPassword') ? 'signup-confirm-error' : undefined} />
        {fieldError('confirmPassword') ? <p id="signup-confirm-error" role="alert" className="mt-1 text-sm text-red-700">{fieldError('confirmPassword')}</p> : null}
      </div>
      <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4">
        <input id="signup-consent" type="checkbox" checked={fields.consent} onChange={(event) => update('consent', event.target.checked)} className="mt-1 h-4 w-4 accent-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700" />
        <label htmlFor="signup-consent" className="text-sm leading-relaxed text-amber-950">
          I confirm that I am authorised to register this school, that the school accepts the{' '}
          <Link href="/terms-of-use" className="font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Terms of Service</Link>
          {' '}and{' '}
          <Link href="/privacy-policy" className="font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Privacy Policy</Link>
          , and that the school will obtain any parental consent required by law before students under 18 use Student Assistant.
          <span className="sr-only"> {CONSENT_TEXT}</span>
        </label>
      </div>
      {fieldError('consent') ? <p role="alert" className="text-sm text-red-700">{fieldError('consent')}</p> : null}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="signup-website">Leave this field empty</label>
        <input id="signup-website" name="honeypot" tabIndex={-1} autoComplete="off" />
      </div>
      {errors.form ? <p role="alert" className="text-sm text-red-700">{errors.form}</p> : null}
      <div aria-live="polite">
        <InlineSpinner type="submit" loading={loading} label="Continue" loadingLabel="Sending confirmation..." className="min-h-[48px] bg-amber-700 text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900" />
      </div>
    </form>
  )
}
