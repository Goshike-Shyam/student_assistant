'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle } from 'lucide-react'
import { AppLogo } from '@/components/ui/app-logo'
import { PasswordInput } from '@/components/shared/PasswordInput'
import { InlineSpinner } from '@/components/shared/loaders'
import { SchoolBadge } from '@/components/school/SchoolBadge'

export default function TeacherLoginPage() {
  const searchParams = useSearchParams()
  const verified = searchParams.get('verified') === 'true'
  const schoolCode = searchParams.get('school')?.toUpperCase() ?? ''
  const reason = searchParams.get('reason')

  /**
   * TEACHER LOGIN REDIRECT CONTRACT
   * MUST use window.location.replace() NOT router.push()
   * router.push() = client-side nav, cookie may not
   *   be committed -> dashboard renders with no session
   * window.location.replace() = full page reload
   *   -> browser commits cookie -> layout has session
   * Do NOT use router.push, router.replace, or
   * router.refresh() after teacher login
   */

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showResend, setShowResend] = useState(false)
  const [resendEmail, setResendEmail] = useState('')
  const [resendLoading, setResendLoading] = useState(false)
  const [resendMessage, setResendMessage] = useState('')
  const [schoolBrand, setSchoolBrand] = useState<{ name: string; logoUrl: string | null } | null>(null)

  useEffect(() => {
    if (!/^SCH[A-Z2-9]{6}$/.test(schoolCode)) return
    fetch(`/api/schools/brand?code=${encodeURIComponent(schoolCode)}`)
      .then((response) => response.json())
      .then((result: { found?: boolean; name?: string; logoUrl?: string | null }) => {
        if (result.found && typeof result.name === 'string') {
          setSchoolBrand({ name: result.name, logoUrl: result.logoUrl ?? null })
        }
      })
      .catch(() => setSchoolBrand(null))
  }, [schoolCode])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch('/api/teacher/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Login failed')
        // Show resend option when email isn't verified
        if (res.status === 403 || (data.error ?? '').toLowerCase().includes('verif')) {
          setShowResend(true)
          setResendEmail(email)
        }
        setLoading(false)
        return
      }

      window.location.replace('/teacher/dashboard')
    } catch {
      setError('An unexpected error occurred')
      setLoading(false)
    }
  }

  async function handleResend(e: React.FormEvent) {
    e.preventDefault()
    setResendLoading(true)
    setResendMessage('')
    try {
      const res = await fetch('/api/teacher/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resendEmail }),
      })
      const data = await res.json()
      setResendMessage(data.message ?? 'Verification link sent.')
    } catch {
      setResendMessage('Something went wrong. Please try again.')
    } finally {
      setResendLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#f0fdf4] to-[#e5eeff] dark:from-slate-950 dark:to-slate-900 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-lg p-8 border border-green-100 dark:border-slate-700">
          {/* Header */}
          <div className="mb-8 text-center">
            {schoolBrand ? (
              <div className="mb-4 flex items-center justify-center gap-3">
                <SchoolBadge name={schoolBrand.name} logoUrl={schoolBrand.logoUrl} size={44} />
                <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">{schoolBrand.name}</p>
              </div>
            ) : null}
            <AppLogo
              size={56}
              className="mx-auto mb-4 rounded-2xl border border-slate-100 p-1"
              priority
            />
            <h1 className="font-bold text-2xl text-gray-900 dark:text-slate-100 mb-1">Teacher Portal</h1>
            <p className="text-gray-600 dark:text-slate-400 text-sm">School Assistant — Sign in to continue</p>
          </div>

          {/* Email verified success banner */}
          {verified && (
            <div role="status" className="mb-4 flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">
              <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              Email verified! You can now log in.
            </div>
          )}
          {reason === 'signed_out' || reason === 'password_changed' ? (
            <p role="status" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
              {reason === 'signed_out'
                ? 'You were signed out on all devices. Please sign in again.'
                : 'Your password was updated. Please sign in again.'}
            </p>
          ) : null}

          {error && !showResend && (
            <div
              role="alert"
              className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm"
            >
              {error}
            </div>
          )}

          {/* Email not verified — show resend form */}
          {showResend && (
            <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
              <p role="alert" className="text-amber-800 text-sm font-medium mb-3">
                {error}
              </p>
              <form onSubmit={handleResend} className="space-y-3">
                <div>
                  <label htmlFor="resend-email" className="block text-sm font-semibold text-gray-700 mb-1">
                    Resend verification email to:
                  </label>
                  <input
                    id="resend-email"
                    type="email"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    required
                    aria-required="true"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 rounded-lg text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006e2f]"
                    placeholder="teacher@school.edu"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resendLoading}
                  className="w-full min-h-[40px] bg-amber-600 text-white text-sm font-semibold rounded-lg py-2 hover:bg-amber-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-60"
                >
                  {resendLoading ? 'Sending…' : 'Resend Verification Email'}
                </button>
                {resendMessage && (
                  <p role="status" className="text-sm text-green-700">{resendMessage}</p>
                )}
              </form>
              <button
                type="button"
                onClick={() => setShowResend(false)}
                className="mt-2 text-xs text-gray-500 dark:text-slate-400 hover:underline focus-visible:outline-none"
              >
                Back to login
              </button>
            </div>
          )}

          {!showResend && (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Email */}
              <div>
                <label htmlFor="tl-email" className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  id="tl-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  aria-required="true"
                  className="w-full px-4 py-2.5 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded-lg text-gray-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006e2f] focus-visible:border-transparent"
                  placeholder="teacher@school.edu"
                  disabled={loading}
                />
              </div>

              {/* Password */}
              <div>
                <label htmlFor="tl-pw" className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <PasswordInput
                  id="tl-pw"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  aria-required="true"
                  className="w-full px-4 py-2.5 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded-lg text-gray-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006e2f] focus-visible:border-transparent"
                  placeholder="Your password"
                  disabled={loading}
                />
              </div>

              <InlineSpinner
                type="submit"
                loading={loading}
                label="Sign In"
                loadingLabel="Signing in"
                style={{
                  background: '#006e2f',
                  color: '#fff',
                  border: 'none',
                  width: '100%',
                }}
              />

              {/* Manual resend link */}
              <p className="text-center text-xs text-gray-500 dark:text-slate-400">
                Didn&apos;t receive a verification email?{' '}
                <button
                  type="button"
                  onClick={() => { setShowResend(true); setResendEmail(email) }}
                  className="text-[#0058be] hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0058be] rounded"
                >
                  Resend it
                </button>
              </p>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-gray-600 dark:text-slate-400">
            Don&apos;t have an account?{' '}
            <Link href="/teacher/register" className="text-[#0058be] font-medium hover:underline">
              Register here
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
