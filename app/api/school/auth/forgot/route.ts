import { createHash, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { getAppUrl } from '@/lib/app-url'
import { checkSchoolForgotRateLimit } from '@/lib/rate-limit'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

const RESPONSE = { message: 'If an account matches that email, password reset instructions will be sent.' }

export async function POST(request: NextRequest) {
  let email = ''
  try {
    const body: unknown = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body) && typeof (body as { email?: unknown }).email === 'string') {
      email = (body as { email: string }).email.trim().toLowerCase()
    }
  } catch {
    return NextResponse.json(RESPONSE)
  }

  const limit = await checkSchoolForgotRateLimit(request, email)
  if (!limit.allowed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(RESPONSE)
  }
  try {
    const admin = await prisma.schoolAdmin.findFirst({
      where: { email },
      select: { id: true, email: true, schoolId: true, school: { select: { name: true } } },
    })
    if (admin) {
      const token = randomBytes(32).toString('hex')
      const tokenHash = createHash('sha256').update(token).digest('hex')
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000)
      await prisma.schoolAdminReset.create({
        data: { adminId: admin.id, tokenHash, expiresAt },
      })
      const url = `${getAppUrl()}/school/reset/${encodeURIComponent(token)}`
      const template = renderSchoolEmail({
        type: 'ADMIN_PASSWORD_RESET',
        schoolName: admin.school.name,
        message: 'Use this one-time link to reset your school administrator password. It expires in 60 minutes.',
        url,
        linkText: 'Reset your password',
      })
      await sendSchoolEmail({
        type: 'ADMIN_PASSWORD_RESET',
        to: admin.email,
        schoolId: admin.schoolId,
        dedupeKey: `ADMIN_PASSWORD_RESET:${admin.id}:${tokenHash}`,
        ...template,
      })
    }
  } catch {
    console.error('[school/auth/forgot] Request could not be processed')
  }
  return NextResponse.json(RESPONSE)
}
