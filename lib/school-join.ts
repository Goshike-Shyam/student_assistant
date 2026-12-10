import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prismaClient'
import { getEffectiveSchoolStatus } from '@/lib/school-status'
import { hashPassword, validatePasswordStrength } from '@/lib/admin-auth'
import { normaliseAdmissionNo, schoolStudentEmail } from '@/lib/school-student-id'
import {
  createTeacherWithVerification,
  prepareTeacherRegistration,
  sendTeacherVerification,
} from '@/lib/teacher-registration'
import { applyStudentToSection } from '@/lib/school-sync'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

export type SchoolJoinRole = 'STUDENT' | 'TEACHER'

export type SchoolJoinFailureCode =
  | 'INVALID_TARGET'
  | 'INVITE_UNAVAILABLE'
  | 'LICENCE_UNAVAILABLE'
  | 'SEAT_LIMIT'
  | 'SECTION_REQUIRED'
  | 'ADMISSION_TAKEN'
  | 'NOTICE_REQUIRED'
  | 'INVALID_NAME'
  | 'INVALID_ADMISSION_NO'
  | 'INVALID_EMAIL'
  | 'INVALID_PASSWORD'
  | 'INVALID_TEACHER_PASSWORD'
  | 'EMAIL_EXISTS'
  | 'ROLLOVER_IN_PROGRESS'

export class SchoolJoinError extends Error {
  constructor(readonly code: SchoolJoinFailureCode) {
    super(code)
    this.name = 'SchoolJoinError'
  }
}

export interface SchoolJoinTarget {
  school: {
    id: bigint
    name: string
    schoolCode: string
    logoUrl: string | null
    status: string
    openStudentJoin: boolean
    openTeacherJoin: boolean
    licence: {
      plan: string
      startsAt: Date
      endsAt: Date | null
      trialEndsAt: Date | null
    } | null
  }
  role: SchoolJoinRole
  invite?: {
    id: bigint
    sectionId: bigint | null
    role: string
  }
}

interface ResolveJoinTargetInput {
  token?: string
  schoolCode?: string
  role?: SchoolJoinRole
}

function isJoinableSchool(
  school: SchoolJoinTarget['school'],
  now: Date,
): boolean {
  if (school.status !== 'TRIAL' && school.status !== 'ACTIVE') return false
  if (!school.licence || school.licence.startsAt > now) return false

  const effective = getEffectiveSchoolStatus(school.status, school.licence, now)
  return effective.status === school.status && !effective.expiredByDate
}

export async function resolveJoinTarget({
  token,
  schoolCode,
  role,
}: ResolveJoinTargetInput): Promise<SchoolJoinTarget> {
  const hasToken = typeof token === 'string' && token.trim().length > 0
  const hasCode = typeof schoolCode === 'string' && schoolCode.trim().length > 0
  if (hasToken === hasCode) throw new SchoolJoinError('INVALID_TARGET')

  const now = new Date()
  let target: SchoolJoinTarget

  if (hasToken) {
    const tokenHash = createHash('sha256').update(token!.trim()).digest('hex')
    const invite = await prisma.schoolInvite.findUnique({
      where: { tokenHash },
      include: {
        school: {
          select: {
            id: true,
            name: true,
            schoolCode: true,
            logoUrl: true,
            status: true,
            openStudentJoin: true,
            openTeacherJoin: true,
            licence: {
              select: {
                plan: true,
                startsAt: true,
                endsAt: true,
                trialEndsAt: true,
              },
            },
          },
        },
      },
    })

    if (
      !invite ||
      invite.revokedAt ||
      invite.expiresAt <= now ||
      (invite.maxUses !== null && invite.useCount >= invite.maxUses) ||
      (invite.role !== 'STUDENT' && invite.role !== 'TEACHER') ||
      (role !== undefined && role !== invite.role)
    ) {
      throw new SchoolJoinError('INVITE_UNAVAILABLE')
    }

    target = {
      school: invite.school,
      role: invite.role,
      invite: {
        id: invite.id,
        sectionId: invite.sectionId,
        role: invite.role,
      },
    }
  } else {
    if (role !== 'STUDENT' && role !== 'TEACHER') {
      throw new SchoolJoinError('INVALID_TARGET')
    }

    const school = await prisma.school.findUnique({
      where: { schoolCode: schoolCode!.trim().toUpperCase() },
      select: {
        id: true,
        name: true,
        schoolCode: true,
        logoUrl: true,
        status: true,
        openStudentJoin: true,
        openTeacherJoin: true,
        licence: {
          select: {
            plan: true,
            startsAt: true,
            endsAt: true,
            trialEndsAt: true,
          },
        },
      },
    })

    if (!school) throw new SchoolJoinError('INVALID_TARGET')
    if (
      (role === 'STUDENT' && !school.openStudentJoin) ||
      (role === 'TEACHER' && !school.openTeacherJoin)
    ) {
      throw new SchoolJoinError('INVALID_TARGET')
    }

    target = { school, role }
  }

  if (!isJoinableSchool(target.school, now)) {
    throw new SchoolJoinError('LICENCE_UNAVAILABLE')
  }

  return target
}

async function lockAndCheckSchoolLicence(
  tx: Prisma.TransactionClient,
  schoolId: bigint,
) {
  const [licence] = await tx.$queryRaw<Array<{
    school_status: string
    plan: string
    max_students: number
    starts_at: Date
    ends_at: Date | null
    trial_ends_at: Date | null
  }>>(Prisma.sql`
    SELECT school.status AS school_status,
           licence.plan,
           licence.max_students,
           licence.starts_at,
           licence.ends_at,
           licence.trial_ends_at
    FROM public.school_licences AS licence
    JOIN public.schools AS school ON school.id = licence.school_id
    WHERE licence.school_id = ${schoolId}
    FOR UPDATE OF licence
  `)

  const now = new Date()
  const effective = licence
    ? getEffectiveSchoolStatus(licence.school_status, {
        plan: licence.plan,
        endsAt: licence.ends_at,
        trialEndsAt: licence.trial_ends_at,
      }, now)
    : null

  if (
    !licence ||
    licence.starts_at > now ||
    effective?.status !== licence.school_status ||
    effective.expiredByDate
  ) {
    throw new SchoolJoinError('LICENCE_UNAVAILABLE')
  }

  return licence
}

async function consumeInvite(
  tx: Prisma.TransactionClient,
  target: SchoolJoinTarget,
): Promise<void> {
  if (!target.invite) return

  const updated = await tx.$executeRaw(Prisma.sql`
    UPDATE public.school_invites
    SET use_count = use_count + 1
    WHERE id = ${target.invite.id}
      AND school_id = ${target.school.id}
      AND role = ${target.role}
      AND revoked_at IS NULL
      AND expires_at > now()
      AND (max_uses IS NULL OR use_count < max_uses)
  `)
  if (updated !== 1) throw new SchoolJoinError('INVITE_UNAVAILABLE')
}

function validatePassword(password: string): void {
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new SchoolJoinError('INVALID_PASSWORD')
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

export interface JoinStudentInput {
  token?: string
  schoolCode?: string
  name: string
  admissionNo: string
  password: string
  sectionId?: string
  noticeAccepted: boolean
}

export async function joinStudent(
  input: JoinStudentInput,
  resolvedTarget?: SchoolJoinTarget,
): Promise<{ schoolCode: string }> {
  const name = input.name.trim()
  const admissionNo = normaliseAdmissionNo(input.admissionNo)
  if (name.length < 2 || name.length > 100) throw new SchoolJoinError('INVALID_NAME')
  if (
    admissionNo.length < 1 ||
    admissionNo.length > 40 ||
    !/^[A-Za-z0-9/_-]+$/.test(admissionNo)
  ) {
    throw new SchoolJoinError('INVALID_ADMISSION_NO')
  }
  validatePassword(input.password)
  if (input.noticeAccepted !== true) throw new SchoolJoinError('NOTICE_REQUIRED')

  const target = resolvedTarget ?? await resolveJoinTarget({
    token: input.token,
    schoolCode: input.schoolCode,
    role: 'STUDENT',
  })
  if (target.role !== 'STUDENT') throw new SchoolJoinError('INVALID_TARGET')
  const rollover = await prisma.$queryRaw<Array<{ in_progress: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM school_rollovers
      WHERE school_id = ${target.school.id} AND status = 'RUNNING'
    ) AS in_progress
  `
  if (rollover[0]?.in_progress) throw new SchoolJoinError('ROLLOVER_IN_PROGRESS')
  const passwordHash = await hashPassword(input.password)

  try {
    await prisma.$transaction(async (tx) => {
      const licence = await lockAndCheckSchoolLicence(tx, target.school.id)
      const seatCount = await tx.user.count({
        where: { schoolId: target.school.id, role: 'STUDENT' },
      })
      if (seatCount >= licence.max_students) throw new SchoolJoinError('SEAT_LIMIT')

      await consumeInvite(tx, target)

      const activeYear = await tx.academicYear.findFirst({
        where: { schoolId: target.school.id, status: 'ACTIVE' },
        select: { id: true },
      })
      const sectionId = target.invite?.sectionId ?? (
        input.sectionId && /^\d+$/.test(input.sectionId)
          ? BigInt(input.sectionId)
          : null
      )
      if (!activeYear || sectionId === null) {
        throw new SchoolJoinError('SECTION_REQUIRED')
      }

      const section = await tx.schoolSection.findFirst({
        where: {
          id: sectionId,
          schoolId: target.school.id,
          academicYearId: activeYear.id,
        },
        select: { id: true },
      })
      if (!section) throw new SchoolJoinError('SECTION_REQUIRED')

      const duplicate = await tx.user.findFirst({
        where: {
          schoolId: target.school.id,
          admissionNo,
          role: 'STUDENT',
        },
        select: { id: true },
      })
      if (duplicate) throw new SchoolJoinError('ADMISSION_TAKEN')

      const now = new Date()
      const student = await tx.user.create({
        data: {
          name,
          email: schoolStudentEmail(target.school.id, admissionNo),
          password: passwordHash,
          role: 'STUDENT',
          schoolId: target.school.id,
          schoolJoinedAt: now,
          admissionNo,
          mustChangePassword: false,
          subscriptionPlan: 'FREE',
          subscriptionStatus: 'TRIAL',
          trialEndsAt: now,
        },
        select: { id: true },
      })

      await applyStudentToSection(target.school.id, student.id, section.id, tx)
      await tx.schoolAuditLog.create({
        data: {
          actorType: 'SYSTEM',
          action: 'STUDENT_JOINED',
          schoolId: target.school.id,
          target: student.id,
          meta: {
            inviteId: target.invite?.id.toString() ?? 'code',
            noticeVersion: 'v1',
          },
        },
      })
    }, { maxWait: 5000, timeout: 10000 })
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new SchoolJoinError('ADMISSION_TAKEN')
    throw error
  }

  return { schoolCode: target.school.schoolCode }
}

export interface JoinTeacherInput {
  token?: string
  schoolCode?: string
  name: string
  email: string
  mobile?: string
  password: string
}

export async function joinTeacher(
  input: JoinTeacherInput,
  resolvedTarget?: SchoolJoinTarget,
): Promise<{
  schoolName: string
  emailSent: boolean
}> {
  const name = input.name.trim()
  const email = input.email.trim().toLowerCase()
  if (name.length < 2 || name.length > 100) throw new SchoolJoinError('INVALID_NAME')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new SchoolJoinError('INVALID_EMAIL')
  }
  const passwordStrength = validatePasswordStrength(input.password)
  if (!passwordStrength.valid) throw new SchoolJoinError('INVALID_TEACHER_PASSWORD')

  const target = resolvedTarget ?? await resolveJoinTarget({
    token: input.token,
    schoolCode: input.schoolCode,
    role: 'TEACHER',
  })
  if (target.role !== 'TEACHER') throw new SchoolJoinError('INVALID_TARGET')
  const existing = await prisma.teacher.findUnique({
    where: { email },
    select: { id: true },
  })
  if (existing) throw new SchoolJoinError('EMAIL_EXISTS')

  const prepared = await prepareTeacherRegistration(input.password)
  const now = new Date()

  try {
    await prisma.$transaction(async (tx) => {
      await lockAndCheckSchoolLicence(tx, target.school.id)
      const existingTeacher = await tx.teacher.findUnique({
        where: { email },
        select: { id: true },
      })
      if (existingTeacher) throw new SchoolJoinError('EMAIL_EXISTS')

      await consumeInvite(tx, target)

      const teacher = await createTeacherWithVerification(tx, {
        name,
        email,
        schoolName: target.school.name,
        mobile: input.mobile?.trim() || null,
        schoolId: target.school.id,
        schoolStatus: 'PENDING',
        trialEndsAt: now,
      }, prepared)

      await tx.joinRequest.create({
        data: {
          schoolId: target.school.id,
          teacherId: teacher.id,
          status: 'PENDING',
        },
      })
      await tx.schoolAuditLog.create({
        data: {
          actorType: 'SYSTEM',
          action: 'TEACHER_JOIN_REQUESTED',
          schoolId: target.school.id,
          target: teacher.id.toString(),
          meta: { inviteId: target.invite?.id.toString() ?? 'code' },
        },
      })
    }, { maxWait: 5000, timeout: 10000 })
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new SchoolJoinError('EMAIL_EXISTS')
    throw error
  }

  const emailSent = await sendTeacherVerification(email, name, prepared.verifyToken)
  const admins = await prisma.schoolAdmin.findMany({
    where: { schoolId: target.school.id },
    select: { id: true, email: true },
  })
  const hourKey = new Date().toISOString().slice(0, 13)
  const template = renderSchoolEmail({
    type: 'TEACHER_REQUEST_PENDING',
    schoolName: target.school.name,
    message: `${name} requested to join your school as a teacher. Review the request in the school portal.`,
  })
  for (const admin of admins) {
    await sendSchoolEmail({
      type: 'TEACHER_REQUEST_PENDING',
      to: admin.email,
      schoolId: target.school.id,
      dedupeKey: `TEACHER_REQUEST_PENDING:${target.school.id}:${hourKey}:${admin.id}`,
      ...template,
    })
  }
  return { schoolName: target.school.name, emailSent }
}
