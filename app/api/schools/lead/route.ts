import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { sendSchoolEmail } from '@/lib/email'
import { checkSchoolLeadRateLimit } from '@/lib/rate-limit'

function validEmail(value: string): boolean {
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
    (typeof body.honeypot === 'string' && body.honeypot.trim()) ||
    (body.honeypot !== undefined && typeof body.honeypot !== 'string' && body.honeypot !== null && body.honeypot !== false) ||
    typeof startedAt !== 'number' ||
    Date.now() - startedAt < 3000 ||
    Date.now() - startedAt > 24 * 60 * 60 * 1000
  ) return NextResponse.json({ ok: true })

  const schoolName = typeof body.schoolName === 'string' ? body.schoolName.trim() : ''
  const contactName = typeof body.contactName === 'string' ? body.contactName.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const studentCount = body.studentCount === '' || body.studentCount == null ? null : Number(body.studentCount)
  const errors: Record<string, string> = {}
  if (schoolName.length < 2 || schoolName.length > 150) errors.schoolName = 'Enter a school name.'
  if (contactName.length < 2 || contactName.length > 100) errors.contactName = 'Enter a contact name.'
  if (!validEmail(email)) errors.email = 'Enter a valid email address.'
  if ((body.phone !== undefined && body.phone !== null && typeof body.phone !== 'string') || phone.length > 20 || (phone && !/^[+()\d\s-]+$/.test(phone))) errors.phone = 'Enter a valid phone number.'
  if (studentCount !== null && (!Number.isInteger(studentCount) || studentCount < 1 || studentCount > 1000000)) {
    errors.studentCount = 'Enter an approximate student count.'
  }
  if ((body.message !== undefined && body.message !== null && typeof body.message !== 'string') || message.length > 5000) errors.message = 'Message must be 5000 characters or fewer.'
  if (Object.keys(errors).length) return NextResponse.json({ errors }, { status: 400 })

  const rateLimit = await checkSchoolLeadRateLimit(request)
  if (!rateLimit.allowed) return NextResponse.json({ error: 'Please wait before trying again.' }, { status: 429 })

  try {
    const lead = await prisma.schoolLead.create({
      data: {
        schoolName,
        contactName,
        email,
        phone: phone || null,
        studentCount,
        message: message || null,
        source: 'SCHOOLS_PAGE',
      },
      select: { id: true },
    })
    if (process.env.SALES_NOTIFY_EMAIL) {
      try {
        await sendSchoolEmail({
          to: process.env.SALES_NOTIFY_EMAIL,
          subject: `School enquiry: ${schoolName}`,
          html: `<p>School: ${escapeHtml(schoolName)}</p><p>Contact: ${escapeHtml(contactName)} (${escapeHtml(email)})</p><p>Phone: ${escapeHtml(phone || 'Not provided')}</p><p>Approximate students: ${studentCount ?? 'Not provided'}</p><p>Message: ${escapeHtml(message || 'None')}</p>`,
        })
      } catch (error) {
        console.error('[school lead] Notification email failed:', error)
      }
    }
    return NextResponse.json({ ok: true, id: lead.id.toString() }, { status: 201 })
  } catch (error) {
    console.error('[school lead] Could not store enquiry:', error)
    return NextResponse.json({ error: 'Unable to submit your enquiry.' }, { status: 500 })
  }
}
