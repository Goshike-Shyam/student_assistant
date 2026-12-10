import { Prisma } from '@prisma/client'
import { getEffectiveSchoolStatus } from '@/lib/school-status'
import { applyStudentToSection } from '@/lib/school-sync'
import { logSchoolAudit } from '@/lib/school-audit'
import { createNotification } from '@/lib/notifications'
import { prisma } from '@/lib/prismaClient'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

export type SchoolLinkUserType = 'student' | 'teacher'
export type SchoolLinkActor = { type: 'SCHOOL_ADMIN' | 'PLATFORM_ADMIN'; id: string }

export class SchoolLinkError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'SchoolLinkError'
  }
}

export async function hasPaidPlan(userType: SchoolLinkUserType, id: string) {
  const record = userType === 'student'
    ? await prisma.user.findFirst({
        where: { id, role: 'STUDENT' },
        select: { subscriptionStatus: true, trialEndsAt: true },
      })
    : /^\d+$/.test(id)
      ? await prisma.teacher.findUnique({
          where: { id: BigInt(id) },
          select: { subscriptionStatus: true, trialEndsAt: true },
        })
      : null
  const snapshot = {
    subscription_status: record?.subscriptionStatus ?? null,
    trial_ends_at: record?.trialEndsAt?.toISOString() ?? null,
  }
  return { paid: snapshot.subscription_status === 'ACTIVE', snapshot }
}

export async function createLinkRequest(input: {
  userType: SchoolLinkUserType
  userId: string
  schoolId: bigint
  admissionNo?: string | null
  sectionId?: bigint | null
  initiatedBy: 'USER' | 'SCHOOL_ADMIN'
  initialStatus?: 'PENDING_SCHOOL' | 'PENDING_PLATFORM'
}) {
  const school = await prisma.school.findUnique({
    where: { id: input.schoolId },
    include: { licence: true },
  })
  if (!school || !['TRIAL', 'ACTIVE'].includes(school.status) ||
    getEffectiveSchoolStatus(school.status, school.licence).expiredByDate) {
    throw new SchoolLinkError('SCHOOL_UNAVAILABLE', 'This school is not available for linking.')
  }
  const user = input.userType === 'student'
    ? await prisma.user.findFirst({
        where: { id: input.userId, role: 'STUDENT' },
        select: { schoolId: true },
      })
    : /^\d+$/.test(input.userId)
      ? await prisma.teacher.findUnique({
          where: { id: BigInt(input.userId) },
          select: { schoolId: true },
        })
      : null
  if (!user) throw new SchoolLinkError('USER_NOT_FOUND', 'User not found')
  if (user.schoolId !== null) throw new SchoolLinkError('ALREADY_LINKED', 'This account is already linked to a school.')
  const paidPlan = await hasPaidPlan(input.userType, input.userId)
  const status = input.initialStatus ?? 'PENDING_SCHOOL'
  const request = await prisma.schoolLinkRequest.create({
    data: {
      userType: input.userType,
      userId: input.userId,
      schoolId: input.schoolId,
      admissionNo: input.admissionNo ?? null,
      sectionId: input.sectionId ?? null,
      status,
      hasPaidPlan: paidPlan.paid,
      planSnapshot: paidPlan.snapshot,
      initiatedBy: input.initiatedBy,
    },
    select: { id: true, status: true },
  })
  return { id: request.id.toString(), status: request.status, hasPaidPlan: paidPlan.paid }
}

async function notifyDecision(input: {
  requestId: bigint
  userType: SchoolLinkUserType
  userId: string
  schoolId: bigint
  approved: boolean
  schoolName: string
  mode?: string
}) {
  const student = input.userType === 'student'
    ? await prisma.user.findFirst({ where: { id: input.userId, role: 'STUDENT' }, select: { email: true, name: true } })
    : null
  const teacher = input.userType === 'teacher' && /^\d+$/.test(input.userId)
    ? await prisma.teacher.findUnique({ where: { id: BigInt(input.userId) }, select: { email: true, name: true } })
    : null
  const recipient = student ?? teacher
  if (!recipient) return
  const action = input.approved ? 'approved' : 'rejected'
  await createNotification({
    userId: input.userId,
    userRole: input.userType === 'student' ? 'STUDENT' : 'TEACHER',
    title: `School link ${action}`,
    body: input.approved
      ? `${input.schoolName} approved your school link request.`
      : `${input.schoolName} rejected your school link request.`,
    href: '/settings',
    priority: input.approved ? 'medium' : 'high',
    category: 'system',
  })
  const template = renderSchoolEmail({
    type: 'LINK_REQUEST_DECISION',
    schoolName: input.schoolName,
    message: input.approved
      ? `Your request to link with ${input.schoolName} was approved.`
      : `Your request to link with ${input.schoolName} was rejected.`,
    url: input.approved ? undefined : undefined,
  })
  await sendSchoolEmail({
    type: 'LINK_REQUEST_DECISION',
    to: recipient.email,
    schoolId: input.schoolId,
    dedupeKey: `LINK_REQUEST_DECISION:${input.requestId}:${action}`,
    ...template,
  })
}

export async function executeLink(
  requestId: bigint,
  input: { sectionId?: bigint; mode?: 'KEEP_BOTH' | 'SCHOOL_REPLACES' },
  actor: SchoolLinkActor,
) {
  const request = await prisma.schoolLinkRequest.findUnique({
    where: { id: requestId },
    include: { school: { include: { licence: true } } },
  })
  if (!request) throw new SchoolLinkError('NOT_FOUND', 'Request not found')
  const rollover = await prisma.$queryRaw<Array<{ in_progress: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM school_rollovers
      WHERE school_id = ${request.schoolId} AND status = 'RUNNING'
    ) AS in_progress
  `
  if (rollover[0]?.in_progress) throw new SchoolLinkError(
    'ROLLOVER_IN_PROGRESS',
    'Your school is updating its academic year. Please try again later.',
  )

  let auditMeta: Record<string, unknown> | undefined
  try {
    await prisma.$transaction(async (tx) => {
      const currentRequest = await tx.schoolLinkRequest.findFirst({
        where: { id: requestId, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
      })
      if (!currentRequest) throw new SchoolLinkError('REQUEST_UNAVAILABLE', 'This request is no longer pending.')
      const school = await tx.school.findUnique({
        where: { id: currentRequest.schoolId },
        include: { licence: true },
      })
      if (!school || !['TRIAL', 'ACTIVE'].includes(school.status) ||
        getEffectiveSchoolStatus(school.status, school.licence).expiredByDate) {
        throw new SchoolLinkError('SCHOOL_UNAVAILABLE', 'The school licence is not valid.')
      }

      if (currentRequest.userType === 'student') {
        const student = await tx.user.findFirst({
          where: { id: currentRequest.userId, role: 'STUDENT' },
          select: { id: true, schoolId: true, subscriptionStatus: true, trialEndsAt: true },
        })
        if (!student) throw new SchoolLinkError('USER_NOT_FOUND', 'Student not found')
        if (student.schoolId !== null) throw new SchoolLinkError('ALREADY_LINKED', 'Student is already linked to a school.')
        const licences = await tx.$queryRaw<Array<{ max_students: number }>>`
          SELECT max_students FROM school_licences WHERE school_id = ${school.id} FOR UPDATE
        `
        const licence = licences[0]
        if (!licence) throw new SchoolLinkError('SCHOOL_UNAVAILABLE', 'The school licence is not valid.')
        const seatCount = await tx.user.count({ where: { schoolId: school.id, role: 'STUDENT' } })
        if (seatCount >= licence.max_students) throw new SchoolLinkError('SEAT_LIMIT', 'The school has reached its student seat limit.')
        const admissionNo = currentRequest.admissionNo?.trim()
        if (!admissionNo) throw new SchoolLinkError('ADMISSION_REQUIRED', 'An admission number is required.')
        const duplicate = await tx.user.findFirst({
          where: { schoolId: school.id, role: 'STUDENT', admissionNo, id: { not: student.id } },
          select: { id: true },
        })
        if (duplicate) throw new SchoolLinkError('ADMISSION_TAKEN', 'That admission number is already in use at this school.')
        const activeYear = await tx.academicYear.findFirst({
          where: { schoolId: school.id, status: 'ACTIVE' },
          select: { id: true },
        })
        const sectionId = input.sectionId ?? currentRequest.sectionId
        if (!activeYear || sectionId === null || sectionId === undefined) {
          throw new SchoolLinkError('SECTION_REQUIRED', 'Choose a section from the active academic year.')
        }
        const section = await tx.schoolSection.findFirst({
          where: { id: sectionId, schoolId: school.id, academicYearId: activeYear.id },
          select: { id: true },
        })
        if (!section) throw new SchoolLinkError('SECTION_REQUIRED', 'Choose a section from the active academic year.')
        await tx.user.update({
          where: { id: student.id },
          data: {
            schoolId: school.id,
            admissionNo,
            schoolJoinedAt: new Date(),
          },
        })
        await applyStudentToSection(school.id, student.id, section.id, tx)
        if (input.mode === 'SCHOOL_REPLACES') {
          auditMeta = {
            previousSubscriptionStatus: student.subscriptionStatus,
            previousTrialEndsAt: student.trialEndsAt?.toISOString() ?? null,
          }
          await tx.user.update({
            where: { id: student.id },
            data: { subscriptionStatus: 'EXPIRED' },
          })
        }
      } else {
        if (!/^\d+$/.test(currentRequest.userId)) throw new SchoolLinkError('USER_NOT_FOUND', 'Teacher not found')
        const teacher = await tx.teacher.findUnique({
          where: { id: BigInt(currentRequest.userId) },
          select: { id: true, schoolId: true, subscriptionStatus: true, trialEndsAt: true },
        })
        if (!teacher) throw new SchoolLinkError('USER_NOT_FOUND', 'Teacher not found')
        if (teacher.schoolId !== null) throw new SchoolLinkError('ALREADY_LINKED', 'Teacher is already linked to a school.')
        await tx.teacher.update({
          where: { id: teacher.id },
          data: {
            schoolId: school.id,
            schoolStatus: 'APPROVED',
            ...(input.mode === 'SCHOOL_REPLACES' ? { subscriptionStatus: 'EXPIRED' } : {}),
          },
        })
        if (input.mode === 'SCHOOL_REPLACES') {
          auditMeta = {
            previousSubscriptionStatus: teacher.subscriptionStatus,
            previousTrialEndsAt: teacher.trialEndsAt?.toISOString() ?? null,
          }
        }
      }
      await tx.schoolLinkRequest.update({
        where: { id: requestId },
        data: {
          status: 'APPROVED',
          decisionMode: input.mode ?? (currentRequest.hasPaidPlan ? 'KEEP_BOTH' : null),
          error: null,
          ...(auditMeta ? {
            planSnapshot: {
              ...(currentRequest.planSnapshot as Record<string, unknown>),
              replacedPlan: auditMeta,
            } as Prisma.InputJsonValue,
          } : {}),
        },
      })
    }, { maxWait: 5000, timeout: 10000 })
  } catch (error) {
    const message = (error instanceof Error ? error.message : 'Link request could not be completed').slice(0, 300)
    await prisma.schoolLinkRequest.updateMany({
      where: { id: requestId, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
      data: { status: 'FAILED', error: message },
    })
    throw error
  }

  logSchoolAudit({
    actorType: actor.type,
    actorId: actor.id,
    schoolId: request.schoolId,
    action: 'SCHOOL_LINK_APPROVED',
    target: request.id.toString(),
    meta: { mode: input.mode ?? 'KEEP_BOTH', ...(auditMeta ? { replacedPlan: auditMeta } : {}) },
  })
  await notifyDecision({
    requestId,
    userType: request.userType as SchoolLinkUserType,
    userId: request.userId,
    schoolId: request.schoolId,
    approved: true,
    schoolName: request.school.name,
    mode: input.mode,
  })
  return { ok: true }
}

export async function rejectLinkRequest(input: {
  requestId: bigint
  schoolId?: bigint
  actor: SchoolLinkActor
  note?: string
}) {
  const request = await prisma.schoolLinkRequest.findFirst({
    where: { id: input.requestId, ...(input.schoolId ? { schoolId: input.schoolId } : {}) },
    include: { school: { select: { name: true } } },
  })
  if (!request) return false
  const updated = await prisma.schoolLinkRequest.updateMany({
    where: { id: request.id, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
    data: {
      status: 'REJECTED',
      decisionMode: 'REJECT',
      ...(input.schoolId ? { schoolNote: input.note ?? null } : { platformNote: input.note ?? null }),
      ...(input.schoolId ? { schoolDecidedBy: BigInt(input.actor.id), schoolDecidedAt: new Date() } : { platformDecidedBy: BigInt(input.actor.id), platformDecidedAt: new Date() }),
    },
  })
  if (updated.count !== 1) return false
  logSchoolAudit({
    actorType: input.actor.type,
    actorId: input.actor.id,
    schoolId: request.schoolId,
    action: 'SCHOOL_LINK_REJECTED',
    target: request.id.toString(),
    meta: { note: input.note ?? null },
  })
  await notifyDecision({
    requestId: request.id,
    userType: request.userType as SchoolLinkUserType,
    userId: request.userId,
    schoolId: request.schoolId,
    approved: false,
    schoolName: request.school.name,
  })
  return true
}

export async function queueForPlatform(requestId: bigint, schoolId: bigint, adminId: bigint, note?: string) {
  const updated = await prisma.schoolLinkRequest.updateMany({
    where: { id: requestId, schoolId, status: 'PENDING_SCHOOL' },
    data: {
      status: 'PENDING_PLATFORM',
      schoolDecidedBy: adminId,
      schoolDecidedAt: new Date(),
      schoolNote: note ?? null,
    },
  })
  if (updated.count !== 1) return false
  const request = await prisma.schoolLinkRequest.findUnique({
    where: { id: requestId },
    include: { school: { select: { name: true } } },
  })
  if (request && process.env.SALES_NOTIFY_EMAIL) {
    const template = renderSchoolEmail({
      type: 'LINK_PLATFORM_QUEUE',
      schoolName: request.school.name,
      message: `A paid ${request.userType} requested access to ${request.school.name}. Review the request in the platform admin queue.`,
    })
    await sendSchoolEmail({
      type: 'LINK_PLATFORM_QUEUE',
      to: process.env.SALES_NOTIFY_EMAIL,
      schoolId,
      dedupeKey: `LINK_PLATFORM_QUEUE:${requestId}`,
      ...template,
    })
  }
  logSchoolAudit({
    actorType: 'SCHOOL_ADMIN',
    actorId: adminId.toString(),
    schoolId,
    action: 'SCHOOL_LINK_QUEUED',
    target: requestId.toString(),
  })
  return true
}
