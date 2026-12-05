import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prismaClient'
import { createSchoolSession } from '@/lib/school-auth'
import { checkSchoolLoginRateLimit } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  let body: { email?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }

  const limit = await checkSchoolLoginRateLimit(request, email)
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many login attempts. Try again in 15 minutes.' },
      { status: 429 },
    )
  }

  try {
    const admin = await prisma.schoolAdmin.findUnique({
      where: { email },
      select: {
        id: true,
        schoolId: true,
        passwordHash: true,
        school: { select: { status: true } },
      },
    })
    const valid = admin?.passwordHash ? await bcrypt.compare(password, admin.passwordHash) : false
    if (!admin || !valid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }
    if (admin.school.status === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'This school account is suspended. Contact support.' },
        { status: 403 },
      )
    }

    await createSchoolSession(admin.id, admin.schoolId)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[school/auth/login] Failed:', error)
    return NextResponse.json({ error: 'Login failed. Please try again.' }, { status: 500 })
  }
}
