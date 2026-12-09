import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { validatePasswordStrength } from '@/lib/admin-auth'
import { createNotification } from '@/lib/notifications'
import {
  createTeacherWithVerification,
  prepareTeacherRegistration,
  sendTeacherVerification,
} from '@/lib/teacher-registration'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, email, password, schoolName, mobile } = body

    // Input validation
    if (!name?.trim() || !email?.trim() || !password || !schoolName?.trim()) {
      return NextResponse.json(
        { error: 'Name, email, password, and school name are required' },
        { status: 400 },
      )
    }

    const emailNorm = email.toLowerCase().trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 })
    }

    const pwStrength = validatePasswordStrength(password)
    if (!pwStrength.valid) {
      return NextResponse.json({ error: pwStrength.errors[0] }, { status: 400 })
    }

    // Check uniqueness
    const existing = await prisma.teacher.findUnique({ where: { email: emailNorm } })
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 },
      )
    }

    const prepared = await prepareTeacherRegistration(password)
    const trialEndsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)

    // Create teacher and verification token in transaction
    const teacher = await prisma.$transaction(async (tx) => {
      const created = await createTeacherWithVerification(tx, {
        name: name.trim(),
        email: emailNorm,
        schoolName: schoolName.trim(),
        mobile: mobile?.trim() ?? null,
        trialEndsAt,
      }, prepared)

      return created
    })

    const superAdmin = await prisma.admin.findFirst({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })
    if (superAdmin) {
      await createNotification({
        userId: superAdmin.id.toString(),
        userRole: 'ADMIN',
        title: 'New user registered',
        body: `${name.trim()} signed up as a teacher account.`,
        href: '/admin/users',
        priority: 'low',
        category: 'system',
      })
    }

    // Send verification email — isolated so account creation is never rolled back on email failure
    const emailSent = await sendTeacherVerification(emailNorm, name.trim(), prepared.verifyToken)
    if (emailSent) {
      console.log('[teacher/register] Verification email sent to:', emailNorm)
    }

    return NextResponse.json(
      {
        message: emailSent
          ? 'Check your email to verify your account'
          : 'Account created. Verification email could not be sent — use "Resend Verification Email" on the login page.',
        emailSent,
      },
      { status: 201 },
    )
  } catch (err: any) {
    console.error('[teacher/register]', err)
    return NextResponse.json({ error: 'Registration failed. Please try again.' }, { status: 500 })
  }
}
