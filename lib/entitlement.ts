import { prisma } from '@/lib/prismaClient'
import { isSubscriptionActive } from '@/lib/trial'

export type EntitlementUserType = 'student' | 'teacher' | 'parent'
export type EntitlementSource = 'OVERRIDE_ALLOW' | 'OVERRIDE_DENY' | 'SCHOOL' | 'PERSONAL' | 'NONE'
export type EntitlementReason =
  | 'OVERRIDE_DENY'
  | 'SCHOOL_EXPIRED'
  | 'SCHOOL_SUSPENDED'
  | 'PERSONAL_EXPIRED'

export interface EntitlementOverrideInput {
  mode: 'ALLOW' | 'DENY'
  expiresAt?: Date | string | null
  revokedAt?: Date | string | null
}

export interface SchoolEntitlementInput {
  id?: string
  name?: string
  status: string
  licence?: {
    plan: string
    endsAt?: Date | string | null
    trialEndsAt?: Date | string | null
  } | null
}

export interface PersonalEntitlementInput {
  status?: string | null
  trialEndsAt?: Date | string | null
}

export interface EvaluateAccessInput {
  now: Date
  override?: EntitlementOverrideInput | null
  school?: SchoolEntitlementInput | null
  personal: PersonalEntitlementInput
}

export interface AccessResult {
  allowed: boolean
  source: EntitlementSource
  reason?: EntitlementReason
  trialEndsAt?: Date | string | null
  schoolName?: string
  schoolId?: string
  mustChangePassword?: boolean
}

function isOverrideActive(override: EntitlementOverrideInput | null | undefined, now: Date): boolean {
  if (!override || override.revokedAt) return false
  return !override.expiresAt || new Date(override.expiresAt).getTime() > now.getTime()
}

function isSchoolLicenceActive(school: SchoolEntitlementInput, now: Date): boolean {
  const licence = school.licence
  if (!licence) return false
  if (school.status === 'TRIAL') {
    return Boolean(licence.trialEndsAt) &&
      new Date(licence.trialEndsAt as Date | string).getTime() > now.getTime()
  }
  if (school.status === 'ACTIVE') {
    return !licence.endsAt || new Date(licence.endsAt).getTime() > now.getTime()
  }
  return false
}

export function evaluateAccess(input: EvaluateAccessInput): AccessResult {
  const { now, override, school, personal } = input
  if (isOverrideActive(override, now)) {
    if (override?.mode === 'DENY') return { allowed: false, source: 'OVERRIDE_DENY', reason: 'OVERRIDE_DENY' }
    if (override?.mode === 'ALLOW') return { allowed: true, source: 'OVERRIDE_ALLOW' }
  }

  if (school && isSchoolLicenceActive(school, now)) {
    return { allowed: true, source: 'SCHOOL', schoolName: school.name }
  }

  if (isSubscriptionActive(personal.status, personal.trialEndsAt, now)) {
    return {
      allowed: true,
      source: 'PERSONAL',
      trialEndsAt: personal.trialEndsAt,
      ...(school?.name ? { schoolName: school.name } : {}),
    }
  }

  if (school?.status === 'SUSPENDED') {
    return { allowed: false, source: 'NONE', reason: 'SCHOOL_SUSPENDED', schoolName: school.name }
  }
  if (school) {
    return { allowed: false, source: 'NONE', reason: 'SCHOOL_EXPIRED', schoolName: school.name }
  }
  return { allowed: false, source: 'NONE', reason: 'PERSONAL_EXPIRED' }
}

type PersonalAccess = { status: string | null; trialEndsAt: Date | null }

function personalRule(personal: PersonalAccess, now: Date): AccessResult {
  return evaluateAccess({ now, personal })
}

export async function getAccess(userType: EntitlementUserType, id: string): Promise<AccessResult> {
  const now = new Date()
  let personal: PersonalAccess = { status: null, trialEndsAt: null }
  let mustChangePassword = false

  try {
    let schoolId: bigint | null = null
    let parentEmail: string | null = null

    if (userType === 'teacher') {
      if (!/^\d+$/.test(id)) return personalRule(personal, now)
      const teacher = await prisma.teacher.findUnique({
        where: { id: BigInt(id) },
        select: { schoolId: true, subscriptionStatus: true, trialEndsAt: true },
      })
      if (!teacher) return personalRule(personal, now)
      schoolId = teacher.schoolId
      personal = { status: teacher.subscriptionStatus, trialEndsAt: teacher.trialEndsAt }
    } else {
      const user = await prisma.user.findFirst({
        where: { id, role: userType === 'student' ? 'STUDENT' : 'PARENT' },
        select: {
          schoolId: true,
          email: true,
          parentEmail: true,
          subscriptionStatus: true,
          trialEndsAt: true,
          mustChangePassword: true,
        },
      })
      if (!user) return personalRule(personal, now)
      schoolId = user.schoolId
      parentEmail = user.email
      personal = { status: user.subscriptionStatus, trialEndsAt: user.trialEndsAt }
      mustChangePassword = userType === 'student' && user.mustChangePassword
    }

    const override = await prisma.entitlementOverride.findFirst({
      where: {
        userType,
        userId: id,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { mode: true, expiresAt: true, revokedAt: true },
    })

    if (userType === 'parent' && parentEmail) {
      const linkedStudents = await prisma.user.findMany({
        where: { role: 'STUDENT', parentEmail },
        select: { schoolId: true },
      })
      const linkedSchoolIds = linkedStudents
        .map((student) => student.schoolId)
        .filter((value): value is bigint => value !== null)
      let linkedSchools: SchoolEntitlementInput[] = []
      if (linkedSchoolIds.length > 0) {
        const linkedSchoolRows = await prisma.school.findMany({
          where: { id: { in: linkedSchoolIds } },
          include: { licence: true },
        })
        linkedSchools = linkedSchoolRows.map((school) => ({
          id: school.id.toString(),
          name: school.name,
          status: school.status,
          licence: school.licence,
        }))
      }
      const validSchool = linkedSchools.find((school) =>
        isSchoolLicenceActive(school, now),
      )
      const fallbackSchool = linkedSchools[0]
      return evaluateAccess({
        now,
        override: override && (override.mode === 'ALLOW' || override.mode === 'DENY')
          ? { ...override, mode: override.mode }
          : null,
        school: validSchool ?? fallbackSchool ?? null,
        personal,
      })
    }

    let school: SchoolEntitlementInput | null = null
    if (schoolId !== null) {
      const schoolRow = await prisma.school.findUnique({
        where: { id: schoolId },
        include: { licence: true },
      })
      if (schoolRow) {
        school = {
          id: schoolRow.id.toString(),
          name: schoolRow.name,
          status: schoolRow.status,
          licence: schoolRow.licence,
        }
      }
    }
    const result = evaluateAccess({
      now,
      override: override && (override.mode === 'ALLOW' || override.mode === 'DENY')
        ? { ...override, mode: override.mode }
        : null,
      school,
      personal,
    })
    const withSchool = schoolId === null ? result : { ...result, schoolId: schoolId.toString() }
    return userType === 'student' ? { ...withSchool, mustChangePassword } : withSchool
  } catch (error) {
    console.error(`[Entitlement] Failed to load ${userType} access; using personal plan:`, error)
    const result = personalRule(personal, now)
    return userType === 'student' ? { ...result, mustChangePassword } : result
  }
}

export async function seatsAvailable(schoolId: string | bigint): Promise<number> {
  const licence = await prisma.schoolLicence.findUnique({
    where: { schoolId: BigInt(schoolId) },
    select: { maxStudents: true },
  })
  if (!licence) return 0
  const students = await prisma.user.count({
    where: { schoolId: BigInt(schoolId), role: 'STUDENT' },
  })
  return Math.max(0, licence.maxStudents - students)
}
