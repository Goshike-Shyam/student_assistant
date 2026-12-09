import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { getClientIp, checkSchoolVerifyRateLimit } from '@/lib/rate-limit'
import { createSchoolFromSignup } from '@/lib/school-onboarding'
import { createSchoolSession } from '@/lib/school-auth'
import { sendSchoolEmail } from '@/lib/email'

const INVALID_LINK = 'This confirmation link is invalid or has expired.'

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

export async function POST(request: NextRequest) {
  const rateLimit = await checkSchoolVerifyRateLimit(request)
  if (!rateLimit.allowed) {
    return NextResponse.json({ ok: false, message: INVALID_LINK }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, message: INVALID_LINK }, { status: 400 })
  }
  const token = typeof body?.token === 'string' ? body.token : ''
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return NextResponse.json({ ok: false, message: INVALID_LINK }, { status: 400 })
  }

  try {
    const tokenHash = createHash('sha256').update(token).digest('hex')
    const signup = await prisma.schoolSignup.findUnique({ where: { tokenHash } })
    if (!signup || !signup.expiresAt || signup.expiresAt.getTime() <= Date.now()) {
      return NextResponse.json({ ok: false, message: INVALID_LINK }, { status: 400 })
    }

    const { schoolId, adminId } = await createSchoolFromSignup(signup, getClientIp(request))
    await createSchoolSession(adminId, schoolId)

    if (process.env.SALES_NOTIFY_EMAIL) {
      try {
        await sendSchoolEmail({
          to: process.env.SALES_NOTIFY_EMAIL,
          subject: `New school trial: ${signup.schoolName ?? 'School'}`,
          html: `<p>School: ${escapeHtml(signup.schoolName ?? '')}</p><p>City: ${escapeHtml(signup.city ?? '')}</p><p>Boards: ${escapeHtml(signup.boards ?? '')}</p><p>Admin email: ${escapeHtml(signup.email)}</p>`,
        })
      } catch {
        // Sales notification failures must not block a verified signup.
      }
    }

    return NextResponse.json({ ok: true, redirect: '/school/dashboard?welcome=1' })
  } catch (error) {
    console.error('[school verify] Confirmation failed:', error)
    return NextResponse.json({ ok: false, message: INVALID_LINK }, { status: 400 })
  }
}
