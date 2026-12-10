import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import bcrypt from 'bcryptjs'
import { COOKIE_NAMES, getDailySessionExpiresAt, getDailySessionMaxAge } from '@/lib/session-config'
import { signStudentSession } from '@/lib/student-session'
import { checkStudentSchoolLoginRateLimit } from '@/lib/rate-limit'
import { normaliseAdmissionNo } from '@/lib/school-student-id'

interface SignInUser {
  id: string
  email: string
  name: string
  role: string
  grade: number | null
  curriculum: string | null
  password: string
}

function createSignInResponse(user: SignInUser) {
  const response = NextResponse.json(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        grade: user.grade,
        curriculum: user.curriculum,
      },
    },
    { status: 200 },
  )

  response.cookies.set(COOKIE_NAMES.student, signStudentSession({
    userId: user.id,
    role: 'STUDENT',
    board: user.curriculum ?? 'CBSE',
    exp: getDailySessionExpiresAt(),
    iat: Math.floor(Date.now() / 1000),
    trialEndsAt: null,
    subscriptionStatus: null,
  }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: getDailySessionMaxAge(),
  })

  return response
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode?: string
      email?: string
      schoolCode?: string
      admissionNo?: string
      password?: string
    }
    const password = String(body.password ?? '')

    if (body.mode === 'school') {
      const schoolCode = String(body.schoolCode ?? '').trim().toUpperCase()
      const admissionNo = normaliseAdmissionNo(String(body.admissionNo ?? ''))
      const limit = await checkStudentSchoolLoginRateLimit(req, schoolCode, admissionNo)
      if (!limit.allowed) {
        return NextResponse.json(
          { error: 'Too many sign-in attempts. Please try again later.' },
          { status: 429, headers: { 'Retry-After': String(limit.retryAfterSecs ?? 900) } },
        )
      }

      const school = schoolCode
        ? await prisma.school.findUnique({
            where: { schoolCode },
            select: { id: true },
          })
        : null
      const user = school && admissionNo && password
        ? await prisma.user.findFirst({
            where: { schoolId: school.id, admissionNo, role: 'STUDENT' },
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
              grade: true,
              curriculum: true,
              password: true,
            },
          })
        : null
      const valid = user?.password?.startsWith('$2')
        ? await bcrypt.compare(password, user.password)
        : false
      if (!user || !valid) {
        return NextResponse.json(
          { error: 'Invalid school code, admission number or password.' },
          { status: 401 },
        )
      }
      return createSignInResponse(user)
    }

    const email = String(body.email ?? '').trim().toLowerCase()

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 },
      )
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        grade: true,
        curriculum: true,
        password: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    // Safety: ensure password field is hashed. If plaintext detected, reject and ask to run migration.
    const stored = (user as any).password
    if (!stored || typeof stored !== 'string' || !stored.startsWith('$2')) {
      console.error('[Signin] Unhashed password detected for user id:', user.id)
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    const valid = await bcrypt.compare(password, stored)
    if (!valid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    return createSignInResponse(user)
  } catch (err: unknown) {
    const e = err as { message?: string }
    console.error('[Signin] Error:', e?.message ?? err)
    return NextResponse.json(
      { error: 'Sign in failed. Please try again.' },
      { status: 500 },
    )
  }
}
