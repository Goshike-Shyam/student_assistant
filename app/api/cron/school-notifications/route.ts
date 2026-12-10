import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { renderSchoolEmail, type SchoolEmailType } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

export const maxDuration = 60

function dayString(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function daysBetween(end: Date, now: Date): number {
  const endDay = Date.parse(`${dayString(end)}T00:00:00.000Z`)
  const nowDay = Date.parse(`${dayString(now)}T00:00:00.000Z`)
  return Math.round((endDay - nowDay) / 86400000)
}

async function notifyAdmins(input: {
  schoolId: bigint
  schoolName: string
  admins: Array<{ id: bigint; email: string }>
  type: SchoolEmailType
  key: string
  message: string
}) {
  const template = renderSchoolEmail({
    type: input.type,
    schoolName: input.schoolName,
    message: input.message,
  })
  for (const admin of input.admins) {
    await sendSchoolEmail({
      type: input.type,
      to: admin.email,
      schoolId: input.schoolId,
      dedupeKey: `${input.key}|admin:${admin.id}`.slice(0, 120),
      subject: template.subject,
      html: template.html,
      text: template.text,
    })
  }
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  const supplied = request.headers.get('authorization')
  if (!secret || supplied !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  const now = new Date()
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  let processed = 0
  let swept = 0
  let emailAttempts = 0
  const schools = await prisma.school.findMany({
    where: { status: { in: ['TRIAL', 'ACTIVE'] } },
    orderBy: { id: 'asc' },
    take: 200,
    include: {
      licence: true,
      admins: { select: { id: true, email: true } },
    },
  })
  const expiredTrialStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7))
  const expiredTrialEnd = new Date(expiredTrialStart.getTime() + 24 * 60 * 60 * 1000)
  const expiredTrialReminders = schools.length < 200
    ? await prisma.school.findMany({
        where: {
          status: 'EXPIRED',
          licence: { is: { trialEndsAt: { gte: expiredTrialStart, lt: expiredTrialEnd } } },
        },
        orderBy: { id: 'asc' },
        take: 200 - schools.length,
        include: {
          licence: true,
          admins: { select: { id: true, email: true } },
        },
      })
    : []
  const batch = [...schools, ...expiredTrialReminders]

  for (const school of batch) {
    processed += 1
    const licence = school.licence
    if (!licence) continue
    if (school.status === 'EXPIRED') {
      if (licence.trialEndsAt && daysBetween(licence.trialEndsAt, now) === -7) {
        await notifyAdmins({
          schoolId: school.id,
          schoolName: school.name,
          admins: school.admins,
          type: 'TRIAL_REMINDER',
          key: `${school.id}:TRIAL_REMINDER:-7:${dayString(licence.trialEndsAt)}`,
          message: 'Your trial expired 7 days ago. Review your school account to restore access.',
        })
        emailAttempts += school.admins.length
      }
      continue
    }

    const expired = school.status === 'TRIAL'
      ? licence.trialEndsAt !== null && licence.trialEndsAt < now
      : licence.endsAt !== null && licence.endsAt < now
    if (expired) {
      await prisma.school.updateMany({
        where: { id: school.id, status: school.status },
        data: { status: 'EXPIRED' },
      })
      logSchoolAudit({
        actorType: 'SYSTEM',
        actorId: 'school-notifications-cron',
        schoolId: school.id,
        action: 'SCHOOL_STATUS_EXPIRED',
        meta: { previousStatus: school.status },
      })
      swept += 1
    }

    const reminderDate = school.status === 'TRIAL' ? licence.trialEndsAt : licence.endsAt
    if (reminderDate) {
      const daysLeft = daysBetween(reminderDate, now)
      const type: SchoolEmailType = school.status === 'TRIAL' ? 'TRIAL_REMINDER' : 'LICENCE_REMINDER'
      const thresholds = school.status === 'TRIAL' ? [3, 0, -7] : [30, 7, 1, 0]
      if (thresholds.includes(daysLeft)) {
        const label = daysLeft === 0 ? 'ends today' : daysLeft === -7 ? 'expired 7 days ago' : `${daysLeft} day(s) remaining`
        await notifyAdmins({
          schoolId: school.id,
          schoolName: school.name,
          admins: school.admins,
          type,
          key: `${school.id}:${type}:${daysLeft}:${dayString(reminderDate)}`,
          message: `Your ${school.status === 'TRIAL' ? 'trial' : 'licence'} ${label}. Review your school account to avoid interruptions.`,
        })
        emailAttempts += school.admins.length
      }
    }

    const seatsUsed = await prisma.user.count({
      where: { schoolId: school.id, role: 'STUDENT' },
    })
    const seatThreshold = seatsUsed >= licence.maxStudents
      ? 100
      : seatsUsed >= Math.ceil(licence.maxStudents * 0.9)
        ? 90
        : null
    if (seatThreshold !== null) {
      const licenceDate = licence.endsAt ? dayString(licence.endsAt) : dayString(licence.trialEndsAt ?? now)
      await notifyAdmins({
        schoolId: school.id,
        schoolName: school.name,
        admins: school.admins,
        type: 'SEAT_ALERT',
        key: `${school.id}:SEAT_ALERT:${seatThreshold}:${licenceDate}`,
        message: `Your school has used ${seatsUsed} of ${licence.maxStudents} student seats (${seatThreshold}%).`,
      })
      emailAttempts += school.admins.length
    }

    const [teacherRequests, linkRequests] = await Promise.all([
      prisma.joinRequest.count({
        where: { schoolId: school.id, status: 'PENDING', createdAt: { lte: cutoff } },
      }),
      prisma.schoolLinkRequest.count({
        where: { schoolId: school.id, status: 'PENDING_SCHOOL', createdAt: { lte: cutoff } },
      }),
    ])
    if (teacherRequests + linkRequests > 0) {
      await notifyAdmins({
        schoolId: school.id,
        schoolName: school.name,
        admins: school.admins,
        type: 'LINK_REQUEST_PENDING',
        key: `${school.id}:PENDING_DIGEST:${dayString(now)}`,
        message: `Daily digest: ${teacherRequests} teacher join request(s) and ${linkRequests} school link request(s) have been waiting more than 24 hours.`,
      })
      emailAttempts += school.admins.length
    }
  }

  return NextResponse.json({ processed, swept, emailAttempts })
}
