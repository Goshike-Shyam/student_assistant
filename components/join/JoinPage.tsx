'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { PasswordInput } from '@/components/shared/PasswordInput'
import { InlineSpinner } from '@/components/shared/loaders'
import { SchoolBadge } from '@/components/school/SchoolBadge'

const INVALID_MESSAGE =
  'This link or code is invalid or has expired. Please ask your school for a new one.'

type Role = 'STUDENT' | 'TEACHER'
type Field = 'name' | 'admissionNo' | 'sectionId' | 'email' | 'password' | 'confirmPassword' | 'noticeAccepted'

interface JoinInfo {
  valid: boolean
  role: Role
  school: { name: string; logoUrl: string | null }
  section?: { grade: string; label: string }
  sections?: Array<{ id: string; grade: string; label: string }>
}

interface JoinPageProps {
  token?: string
  schoolCode?: string
  role?: Role
}

const inputClass =
  'min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-800 dark:text-white'

export function JoinPage({ token, schoolCode, role }: JoinPageProps) {
  const [info, setInfo] = useState<JoinInfo | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [loadingInfo, setLoadingInfo] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [formError, setFormError] = useState('')
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [name, setName] = useState('')
  const [admissionNo, setAdmissionNo] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [noticeAccepted, setNoticeAccepted] = useState(false)
  const [successSchool, setSuccessSchool] = useState('')
  const [successLogoUrl, setSuccessLogoUrl] = useState<string | null>(null)
  const fields = useRef<Partial<Record<Field, HTMLElement | null>>>({})

  useEffect(() => {
    const params = new URLSearchParams()
    if (token) params.set('token', token)
    if (schoolCode) params.set('code', schoolCode)
    if (role) params.set('role', role)

    fetch(`/api/join/info?${params.toString()}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json() as JoinInfo
        if (!response.ok || !data.valid) {
          setInvalid(true)
          return
        }
        setInfo(data)
      })
      .catch(() => setInvalid(true))
      .finally(() => setLoadingInfo(false))
  }, [role, schoolCode, token])

  function focusFirstError(nextErrors: Partial<Record<Field, string>>) {
    const order: Field[] = [
      'name',
      'admissionNo',
      'sectionId',
      'email',
      'password',
      'confirmPassword',
      'noticeAccepted',
    ]
    const first = order.find((field) => nextErrors[field])
    if (first) requestAnimationFrame(() => fields.current[first]?.focus())
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setErrors({})

    const localErrors: Partial<Record<Field, string>> = {}
    if (password !== confirmPassword) localErrors.confirmPassword = 'Passwords do not match.'
    if (info?.role === 'STUDENT' && !noticeAccepted) {
      localErrors.noticeAccepted = 'Please accept the school notice before joining.'
    }
    if (Object.keys(localErrors).length) {
      setErrors(localErrors)
      focusFirstError(localErrors)
      return
    }

    setSubmitting(true)
    try {
      const endpoint = info?.role === 'STUDENT' ? '/api/join/student' : '/api/join/teacher'
      const website = String(new FormData(event.currentTarget).get('website') ?? '')
      const body = {
        ...(token ? { token } : { schoolCode }),
        name,
        password,
        website,
        ...(info?.role === 'STUDENT'
          ? { admissionNo, sectionId, noticeAccepted }
          : { email, mobile }),
      }
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const result = await response.json() as {
        error?: string
        field?: Field
        schoolCode?: string
      }
      if (!response.ok) {
        if (result.field) {
          const nextErrors = { [result.field]: result.error ?? 'Check this field.' } as Partial<Record<Field, string>>
          setErrors(nextErrors)
          focusFirstError(nextErrors)
        } else {
          setFormError(result.error ?? 'Unable to complete your request. Please try again.')
        }
        return
      }

      if (info?.role === 'STUDENT') {
        window.location.assign(`/login?school=${encodeURIComponent(result.schoolCode ?? schoolCode ?? '')}&joined=1`)
      } else {
        setSuccessSchool(info?.school.name ?? '')
        setSuccessLogoUrl(info?.school.logoUrl ?? null)
        setSuccess(true)
      }
    } catch {
      setFormError('Unable to complete your request. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loadingInfo) {
    return <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-5"><p role="status">Loading school information…</p></main>
  }

  if (invalid || !info) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
        <p role="alert" className="text-lg font-semibold text-red-700 dark:text-red-300">{INVALID_MESSAGE}</p>
        <Link href="/login" className="min-h-[44px] rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Go to login</Link>
      </main>
    )
  }

  if (success) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
        <SchoolBadge name={successSchool} logoUrl={successLogoUrl} size={56} />
        <h1 className="text-2xl font-bold">Request submitted</h1>
        <p>Your request has been sent to {successSchool}. You can sign in once the school administrator approves you.</p>
        <Link href="/teacher/login" className="min-h-[44px] rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Go to teacher login</Link>
      </main>
    )
  }

  const noStudentSections =
    info.role === 'STUDENT' && !info.section && (info.sections?.length ?? 0) === 0

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10">
      <section className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-8">
        <header className="text-center">
          <div className="mb-4 flex justify-center"><SchoolBadge name={info.school.name} logoUrl={info.school.logoUrl} size={64} /></div>
          <h1 className="text-2xl font-bold">{info.school.name}</h1>
          <p className="mt-1 text-slate-600 dark:text-slate-300">Join as a {info.role === 'STUDENT' ? 'student' : 'teacher'}</p>
        </header>

        {formError ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{formError}</p> : null}
        {noStudentSections ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Your school has no active sections available. Please ask your school administrator.</p> : null}

        <form className="space-y-4" onSubmit={(event) => void submit(event)} noValidate>
          <div>
            <label htmlFor="join-name" className="mb-1.5 block text-sm font-medium">Name</label>
            <input id="join-name" ref={(node) => { fields.current.name = node }} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required maxLength={100} aria-invalid={Boolean(errors.name)} className={inputClass} />
            {errors.name ? <p role="alert" className="mt-1 text-sm text-red-700">{errors.name}</p> : null}
          </div>

          {info.role === 'STUDENT' ? (
            <>
              <div>
                <label htmlFor="join-admission" className="mb-1.5 block text-sm font-medium">Admission / roll number</label>
                <input id="join-admission" ref={(node) => { fields.current.admissionNo = node }} value={admissionNo} onChange={(event) => setAdmissionNo(event.target.value)} autoComplete="off" required maxLength={40} aria-invalid={Boolean(errors.admissionNo)} className={inputClass} />
                {errors.admissionNo ? <p role="alert" className="mt-1 text-sm text-red-700">{errors.admissionNo}</p> : null}
              </div>
              {info.section ? (
                <p className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">Section: {info.section.grade}-{info.section.label}</p>
              ) : (
                <div>
                  <label htmlFor="join-section" className="mb-1.5 block text-sm font-medium">Section</label>
                  <select id="join-section" ref={(node) => { fields.current.sectionId = node }} value={sectionId} onChange={(event) => setSectionId(event.target.value)} required aria-invalid={Boolean(errors.sectionId)} className={inputClass}>
                    <option value="">Choose a section</option>
                    {(info.sections ?? []).map((section) => <option key={section.id} value={section.id}>{section.grade}-{section.label}</option>)}
                  </select>
                  {errors.sectionId ? <p role="alert" className="mt-1 text-sm text-red-700">{errors.sectionId}</p> : null}
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="join-email" className="mb-1.5 block text-sm font-medium">Email</label>
                <input id="join-email" ref={(node) => { fields.current.email = node }} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required aria-invalid={Boolean(errors.email)} className={inputClass} />
                {errors.email ? <p role="alert" className="mt-1 text-sm text-red-700">{errors.email}</p> : null}
              </div>
              <div>
                <label htmlFor="join-mobile" className="mb-1.5 block text-sm font-medium">Mobile (optional)</label>
                <input id="join-mobile" type="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} autoComplete="tel" className={inputClass} />
              </div>
            </>
          )}

          <div>
            <PasswordInput id="join-password" ref={(node) => { fields.current.password = node }} label="Password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required error={errors.password} />
          </div>
          <div>
            <PasswordInput id="join-confirm-password" ref={(node) => { fields.current.confirmPassword = node }} label="Confirm password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required error={errors.confirmPassword} />
          </div>

          {info.role === 'STUDENT' ? (
            <div>
              <label className="flex items-start gap-3 text-sm">
                <input ref={(node) => { fields.current.noticeAccepted = node }} type="checkbox" checked={noticeAccepted} onChange={(event) => setNoticeAccepted(event.target.checked)} aria-invalid={Boolean(errors.noticeAccepted)} className="mt-1 h-4 w-4 rounded border-slate-300" />
                <span>My school has agreed to the Terms and given parental consent for my use of Student Assistant. <Link className="underline" href="/privacy-policy">Privacy</Link> · <Link className="underline" href="/terms-of-use">Terms</Link></span>
              </label>
              {errors.noticeAccepted ? <p role="alert" className="mt-1 text-sm text-red-700">{errors.noticeAccepted}</p> : null}
            </div>
          ) : null}

          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[10000px] h-px w-px" defaultValue="" />
          <InlineSpinner type="submit" loading={submitting} disabled={submitting || noStudentSections} label={info.role === 'STUDENT' ? 'Create student account' : 'Request to join'} loadingLabel="Submitting…" className="min-h-[44px] w-full rounded-xl bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60" />
        </form>
      </section>
    </main>
  )
}
