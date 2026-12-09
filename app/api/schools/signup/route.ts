import { createHash, randomBytes } from 'crypto'
import bcrypt from 'bcryptjs'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { getAppUrl } from '@/lib/app-url'
import { sendSchoolEmail } from '@/lib/email'
import { getClientIp, checkSchoolSignupRateLimit } from '@/lib/rate-limit'
import { SCHOOL_BOARDS } from '@/lib/school-config'
import { SIGNUP_LINK_HOURS, TERMS_VERSION } from '@/lib/school-config'

const GENERIC_RESPONSE = {
  ok: true,
  message: `If this email can be used, we have sent a confirmation link. It expires in ${SIGNUP_LINK_HOURS} hours.`,
}

function isEmail(value: string): boolean {
  return value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

async function sendAccountExistsEmail(email: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV !== 'production') {
      console.log('[school signup] Existing school administrators should sign in at:', `${getAppUrl()}/school/login`)
    } else {
      console.error('[school signup] Existing-account notification provider is not configured')
    }
    return
  }
  await sendSchoolEmail({
    to: email,
    subject: 'Your school administrator account already exists',
    html: '<p>A school administrator account already uses this email. You can sign in to Student Assistant schools.</p><p><a href="' +
      escapeHtml(`${getAppUrl()}/school/login`) + '">School administrator sign in</a></p>',
  })
}

async function sendSignupEmail(email: string, schoolName: string, url: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV !== 'production') {
      console.log('[school signup] Confirmation link:', url)
    } else {
      console.error('[school signup] Confirmation email provider is not configured')
    }
    return
  }
  await sendSchoolEmail({
    to: email,
    subject: 'Confirm your school registration',
    html: `<p>Hello ${escapeHtml(schoolName)},</p><p>Confirm your school registration using the link below. The link expires in ${SIGNUP_LINK_HOURS} hours.</p><p><a href="${escapeHtml(url)}">Confirm your school</a></p>`,
  })
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const startedAt = body.formStartedAt
  if (
    (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) ||
    (body.honeypot !== undefined && typeof body.honeypot !== 'string' && body.honeypot !== null && body.honeypot !== false) ||
    typeof startedAt !== 'number' ||
    Date.now() - startedAt < 3000 ||
    Date.now() - startedAt > 24 * 60 * 60 * 1000
  ) {
    return NextResponse.json(GENERIC_RESPONSE)
  }

  const schoolName = typeof body.schoolName === 'string' ? body.schoolName.trim() : ''
  const city = typeof body.city === 'string' ? body.city.trim() : ''
  const adminName = typeof body.adminName === 'string' ? body.adminName.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const boards = Array.isArray(body.boards) ? body.boards : []
  const errors: Record<string, string> = {}

  if (schoolName.length < 2 || schoolName.length > 150) errors.schoolName = 'Enter a school name between 2 and 150 characters.'
  if ((body.city !== undefined && body.city !== null && typeof body.city !== 'string') || city.length > 100) errors.city = 'City must be 100 characters or fewer.'
  if (
    boards.length < 1 ||
    boards.some((board) => typeof board !== 'string' || !SCHOOL_BOARDS.includes(board as (typeof SCHOOL_BOARDS)[number]))
  ) errors.boards = 'Choose at least one valid board.'
  if (adminName.length < 2 || adminName.length > 100) errors.adminName = 'Enter a name between 2 and 100 characters.'
  if (!isEmail(email)) errors.email = 'Enter a valid email address.'
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Use at least 8 characters with at least one letter and one number.'
  }
  if (body.consent !== true) errors.consent = 'Consent is required to register this school.'
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ ok: false, errors }, { status: 400 })
  }

  const uniqueBoards = Array.from(new Set(boards as (typeof SCHOOL_BOARDS)[number][]))
  const rateLimit = await checkSchoolSignupRateLimit(request, email)
  if (!rateLimit.allowed) {
    return NextResponse.json({ ok: false, message: 'Please wait before trying again.' }, { status: 429 })
  }

  try {
    const existingAdmin = await prisma.schoolAdmin.findUnique({
      where: { email },
      select: { id: true },
    })
    if (existingAdmin) {
      try {
        await sendAccountExistsEmail(email)
      } catch {
        console.error('[school signup] Existing-account notification failed')
      }
      return NextResponse.json(GENERIC_RESPONSE)
    }

    const rawToken = randomBytes(32).toString('hex')
    const tokenHash = createHash('sha256').update(rawToken).digest('hex')
    const ip = getClientIp(request).slice(0, 64)
    const passwordHash = await bcrypt.hash(password, 12)
    await prisma.schoolSignup.deleteMany({ where: { email } })
    await prisma.schoolSignup.create({
      data: {
        email,
        schoolName,
        city: city || null,
        boards: uniqueBoards.join(','),
        adminName,
        passwordHash,
        tokenHash,
        expiresAt: new Date(Date.now() + SIGNUP_LINK_HOURS * 60 * 60 * 1000),
        consentVersion: TERMS_VERSION,
        consentIp: ip,
      },
    })

    const verifyUrl = `${getAppUrl()}/schools/verify/${rawToken}`
    try {
      await sendSignupEmail(email, schoolName, verifyUrl)
    } catch {
      console.error('[school signup] Confirmation email delivery failed')
    }
    return NextResponse.json(GENERIC_RESPONSE)
  } catch (error) {
    console.error('[school signup] Request failed:', error)
    return NextResponse.json({ error: 'Unable to process school registration.' }, { status: 500 })
  }
}
