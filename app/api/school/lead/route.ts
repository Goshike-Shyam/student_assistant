import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchoolSession } from '@/lib/school-auth'
import { sendSchoolEmail } from '@/lib/email'
import { checkSchoolLeadRateLimit } from '@/lib/rate-limit'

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
  const session = await requireSchoolSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const rateLimit = await checkSchoolLeadRateLimit(request)
  if (!rateLimit.allowed) return NextResponse.json({ error: 'Please wait before trying again.' }, { status: 429 })

  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const studentCount = body.studentCount === '' || body.studentCount == null ? null : Number(body.studentCount)
  if (
    (body.phone !== undefined && body.phone !== null && typeof body.phone !== 'string') ||
    phone.length > 20 ||
    (phone && !/^[+()\d\s-]+$/.test(phone)) ||
    (studentCount !== null && (!Number.isInteger(studentCount) || studentCount < 1 || studentCount > 1000000)) ||
    (body.message !== undefined && body.message !== null && typeof body.message !== 'string') ||
    message.length > 5000
  ) return NextResponse.json({ error: 'Please check the contact details.' }, { status: 400 })

  try {
    const admin = await prisma.schoolAdmin.findFirst({
      where: { id: BigInt(session.sub), schoolId: BigInt(session.schoolId) },
      select: { name: true, email: true, school: { select: { name: true, city: true } } },
    })
    if (!admin) return NextResponse.json({ error: 'School account not found' }, { status: 404 })

    const lead = await prisma.schoolLead.create({
      data: {
        schoolName: admin.school.name,
        contactName: admin.name,
        email: admin.email,
        phone: phone || null,
        studentCount,
        message: message || null,
        source: 'TRIAL_BANNER',
        schoolId: BigInt(session.schoolId),
      },
      select: { id: true },
    })
    if (process.env.SALES_NOTIFY_EMAIL) {
      try {
        await sendSchoolEmail({
          to: process.env.SALES_NOTIFY_EMAIL,
          subject: `School trial sales enquiry: ${admin.school.name}`,
          html: `<p>School: ${escapeHtml(admin.school.name)}</p><p>City: ${escapeHtml(admin.school.city ?? 'Not provided')}</p><p>Contact: ${escapeHtml(admin.name)} (${escapeHtml(admin.email)})</p><p>Phone: ${escapeHtml(phone || 'Not provided')}</p><p>Approximate students: ${studentCount ?? 'Not provided'}</p><p>Message: ${escapeHtml(message || 'None')}</p>`,
        })
      } catch (error) {
        console.error('[school lead] Trial notification email failed:', error)
      }
    }
    return NextResponse.json({ ok: true, id: lead.id.toString() }, { status: 201 })
  } catch (error) {
    console.error('[school lead] Could not store trial enquiry:', error)
    return NextResponse.json({ error: 'Unable to submit your enquiry.' }, { status: 500 })
  }
}
