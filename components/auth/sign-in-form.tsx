'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppLogo } from '@/components/ui/app-logo';
import { PasswordInput } from '@/components/shared/PasswordInput';
import { InlineSpinner } from '@/components/shared/loaders';
import { SchoolBadge } from '@/components/school/SchoolBadge'

interface User {
  id?: string;
  email?: string;
  name?: string;
  grade?: number | null;
  curriculum?: string | null;
  role?: string;
}

function roleLabel(role?: string): string {
  if (role === 'PARENT') return 'Parent';
  if (role === 'INSTRUCTOR' || role === 'TEACHER') return 'Teacher';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return 'Admin';
  return 'Student';
}

function roleHomePath(role?: string): string {
  if (role === 'PARENT') return '/parent/dashboard';
  if (role === 'INSTRUCTOR' || role === 'TEACHER') return '/teacher/dashboard';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return '/admin';
  return '/dashboard';
}

export default function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'email' | 'school'>('email');
  const [schoolCode, setSchoolCode] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [joinedNotice, setJoinedNotice] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [session, setSession] = useState<User | null>(null);
  const [schoolBrand, setSchoolBrand] = useState<{ name: string; logoUrl: string | null } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reason = params.get('reason')
    if (reason === 'signed_out') setSessionNotice('You were signed out on all devices. Please sign in again.')
    if (reason === 'password_changed') setSessionNotice('Your password was updated. Please sign in again.')
    const queryCode = params.get('school')?.toUpperCase() ?? '';
    const storedCode = localStorage.getItem('sa_school_code')?.toUpperCase() ?? '';
    const code = queryCode || storedCode;
    if (!/^SCH[A-Z2-9]{6}$/.test(code)) {
      localStorage.removeItem('sa_school_code');
      setMode('email');
    } else {
      fetch(`/api/schools/brand?code=${encodeURIComponent(code)}`)
        .then((response) => response.json())
        .then((result: { found?: boolean; name?: string; logoUrl?: string | null }) => {
          if (result.found && typeof result.name === 'string') {
            setSchoolBrand({ name: result.name, logoUrl: result.logoUrl ?? null });
            setSchoolCode(code);
            setMode('school');
          } else {
            localStorage.removeItem('sa_school_code');
            setSchoolBrand(null);
            setMode('email');
          }
        })
        .catch(() => {
          localStorage.removeItem('sa_school_code');
          setSchoolBrand(null);
          setMode('email');
        });
    }
    if (params.get('joined') === '1') {
      setJoinedNotice('Your account has been created. Sign in with your school code and admission number.');
    }
  }, []);
  
  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('Signing in...');

    try {
      const response = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'school'
          ? { mode: 'school', schoolCode, admissionNo, password }
          : { email, password }),
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.message || (mode === 'school' ? errorBody?.error : null) || 'Sign in failed. Please check your credentials.');
      }

      const data = await response.json();
      if (mode === 'school') localStorage.setItem('sa_school_code', schoolCode);
      
      // Store user information in localStorage for the site-header and other components
      localStorage.setItem('userId', data.user?.id || '');
      localStorage.setItem('userName', data.user?.name || 'User');
      localStorage.setItem('userGrade', data.user?.grade ? String(data.user.grade) : '9');
      localStorage.setItem('userBoard', data.user?.curriculum || 'CBSE');
      localStorage.setItem('userRole', roleLabel(data.user?.role));
      
      // Hard redirect ensures browser state is fully committed before protected page load.
      window.location.replace(roleHomePath(data.user?.role));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Sign in failed. Please try again.');
    }
  };

  const handleSignOut = async () => {
    // Clear all user data from localStorage
    localStorage.removeItem('userId');
    localStorage.removeItem('userName');
    localStorage.removeItem('userGrade');
    localStorage.removeItem('userRole');
    
    setSession(null);
    setStatus('Signed out successfully.');
    setEmail('');
    setPassword('');
    
    // Hard redirect avoids stale router cache.
    window.location.replace('/login');
  };

  return (
    <div className="w-full max-w-[420px]">
      {/* Mobile logo */}
      <div className="flex lg:hidden items-center gap-2 mb-8">
        <AppLogo
          size={32}
          className="rounded-xl"
          priority
        />
        <span className="qs font-bold text-xl text-[#006e2f] dark:text-cyan-300">Student Assistant</span>
      </div>

      <div className="mb-8">
        {schoolBrand && mode === 'school' ? (
          <div className="mb-4 flex items-center gap-3">
            <SchoolBadge name={schoolBrand.name} logoUrl={schoolBrand.logoUrl} size={48} />
            <h1 className="qs font-bold text-2xl text-[#0b1c30] dark:text-slate-100 leading-tight">Sign in to {schoolBrand.name}</h1>
          </div>
        ) : (
          <h1 className="qs font-bold text-[38px] text-[#0b1c30] dark:text-slate-100 leading-tight mb-2">Welcome Back</h1>
        )}
        <p className="text-[#6d7b6c] dark:text-slate-400 text-base">Sign in to your account to access your learning dashboard.</p>
      </div>

      {session ? (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#eff4ff] dark:bg-slate-900 border border-[#d8e2ff] dark:border-slate-700 p-5">
            <p className="text-sm text-[#0b1c30] dark:text-slate-200">
              Signed in as <span className="font-semibold text-[#0058be]">{session?.email ?? "Not signed in"}</span>
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              onClick={handleSignOut}
              className="btn-3d-green px-6 py-3.5 bg-[#006e2f] text-white qs font-bold rounded-xl hover:bg-[#005828] transition-colors flex items-center justify-center text-sm"
            >
              Sign out
            </button>
            <Link
              href="/dashboard"
              className="px-6 py-3.5 border-2 border-[#bccbb9] dark:border-slate-600 text-[#0b1c30] dark:text-slate-100 qs font-bold rounded-xl hover:bg-[#f8f9ff] dark:hover:bg-slate-800 transition-all text-center text-sm"
            >
              View dashboard
            </Link>
          </div>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSignIn}>
          {sessionNotice ? <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200">{sessionNotice}</p> : null}
          {joinedNotice ? <p role="status" aria-live="polite" className="rounded-lg bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200">{joinedNotice}</p> : null}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#0b1c30] dark:text-slate-100">Sign in with</legend>
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="radio" name="signin-mode" value="email" checked={mode === 'email'} onChange={() => { setMode('email'); setStatus(null); }} />
              Email
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="radio" name="signin-mode" value="school" checked={mode === 'school'} onChange={() => { setMode('school'); setStatus(null); }} />
              School code
            </label>
          </fieldset>
          {schoolBrand && mode === 'school' ? (
            <button type="button" onClick={() => { setMode('email'); setStatus(null); }} className="min-h-[44px] text-sm font-semibold text-[#0058be] hover:underline">
              Use email sign-in instead
            </button>
          ) : null}
          {mode === 'email' ? <div>
            <label htmlFor="signin-email" className="block text-sm font-semibold text-[#0b1c30] dark:text-slate-100 mb-2.5">Email address</label>
            <input
              id="signin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              className="w-full px-4 py-3 border-2 border-[#bccbb9] dark:border-slate-600 bg-white dark:bg-slate-900 rounded-xl text-[#0b1c30] dark:text-slate-100 placeholder-[#4B5563] dark:placeholder-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 focus-visible:border-[#0058be] transition-colors font-base"
            />
          </div> : (
            <>
              <div>
                <label htmlFor="signin-school-code" className="block text-sm font-semibold text-[#0b1c30] dark:text-slate-100 mb-2.5">School code</label>
                <input id="signin-school-code" type="text" value={schoolCode} onChange={(event) => setSchoolCode(event.target.value.toUpperCase())} placeholder="Enter your school code" required autoComplete="off" className="w-full px-4 py-3 border-2 border-[#bccbb9] dark:border-slate-600 bg-white dark:bg-slate-900 rounded-xl text-[#0b1c30] dark:text-slate-100 placeholder-[#4B5563] dark:placeholder-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 focus-visible:border-[#0058be] transition-colors font-base" />
              </div>
              <div>
                <label htmlFor="signin-admission-no" className="block text-sm font-semibold text-[#0b1c30] dark:text-slate-100 mb-2.5">Admission / roll number</label>
                <input id="signin-admission-no" type="text" value={admissionNo} onChange={(event) => setAdmissionNo(event.target.value)} placeholder="Enter your admission number" required autoComplete="off" className="w-full px-4 py-3 border-2 border-[#bccbb9] dark:border-slate-600 bg-white dark:bg-slate-900 rounded-xl text-[#0b1c30] dark:text-slate-100 placeholder-[#4B5563] dark:placeholder-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 focus-visible:border-[#0058be] transition-colors font-base" />
              </div>
            </>
          )}

          <div>
            <label htmlFor="signin-password" className="block text-sm font-semibold text-[#0b1c30] dark:text-slate-100 mb-2.5">Password</label>
            <PasswordInput
              id="signin-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
              className="w-full px-4 py-3 border-2 border-[#bccbb9] dark:border-slate-600 bg-white dark:bg-slate-900 rounded-xl text-[#0b1c30] dark:text-slate-100 placeholder-[#4B5563] dark:placeholder-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 focus-visible:border-[#0058be] transition-colors font-base"
            />
          </div>

          <InlineSpinner
            type="submit"
            loading={!!status && status.includes('Signing in')}
            label="Continue"
            loadingLabel="Signing in"
            style={{
              background: '#006e2f',
              color: '#fff',
              border: 'none',
              width: '100%',
              marginTop: 32,
              fontFamily: 'Quicksand, sans-serif',
              fontWeight: 700,
            }}
          />

          {status ? (
            <p role="alert" className={`text-sm text-center ${status.includes('successful') ? 'text-[#006e2f] dark:text-emerald-400' : 'text-[#ba1a1a] dark:text-rose-400'}`}>
              {status}
            </p>
          ) : null}

          <div className="pt-4 border-t border-[#e5eeff] dark:border-slate-700">
            <p className="text-sm text-[#6d7b6c] dark:text-slate-400">
              Don't have an account?{' '}
              <Link href="/signup" className="font-semibold text-[#0058be] hover:text-[#003da8]">
                Create one
              </Link>
            </p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <Link href="/join" className="min-h-[44px] inline-flex items-center font-semibold text-[#0058be] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be]">Have a school code? Join your school</Link>
              <Link href="/school/login" className="min-h-[44px] inline-flex items-center font-semibold text-[#0058be] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0058be]">School administrator? Sign in</Link>
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
