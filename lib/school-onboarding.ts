import type { SchoolSignup } from '@prisma/client'
import { CONSENT_TEXT, DEFAULT_TRIAL_DAYS, DEFAULT_TRIAL_SEAT_CAP, TERMS_VERSION } from '@/lib/school-config'
import { prisma } from '@/lib/prismaClient'
import { generateSchoolCode } from '@/lib/school-code'

export async function createSchoolFromSignup(
  signupRow: SchoolSignup,
  ip: string,
): Promise<{ schoolId: bigint; adminId: bigint }> {
  const schoolName = signupRow.schoolName?.trim()
  const adminName = signupRow.adminName?.trim()
  const email = signupRow.email.trim().toLowerCase()
  const passwordHash = signupRow.passwordHash
  const boards = signupRow.boards?.trim()

  if (!schoolName || !adminName || !passwordHash || !boards) {
    throw new Error('Pending school signup is incomplete')
  }

  return prisma.$transaction(async (transaction) => {
    const existingAdmin = await transaction.schoolAdmin.findUnique({
      where: { email },
      select: { id: true },
    })
    if (existingAdmin) throw new Error('School administrator email already exists')

    const schoolCode = await generateSchoolCode(transaction)
    const now = new Date()
    const school = await transaction.school.create({
      data: {
        name: schoolName,
        city: signupRow.city?.trim() || null,
        boards,
        schoolCode,
        status: 'TRIAL',
        createdVia: 'SELF',
      },
      select: { id: true },
    })

    await transaction.schoolLicence.create({
      data: {
        schoolId: school.id,
        plan: 'TRIAL',
        maxStudents: DEFAULT_TRIAL_SEAT_CAP,
        startsAt: now,
        trialEndsAt: new Date(now.getTime() + DEFAULT_TRIAL_DAYS * 24 * 60 * 60 * 1000),
      },
    })

    const admin = await transaction.schoolAdmin.create({
      data: {
        schoolId: school.id,
        name: adminName,
        email,
        passwordHash,
        passwordSetAt: now,
      },
      select: { id: true },
    })

    await transaction.schoolConsent.create({
      data: {
        schoolId: school.id,
        termsVersion: signupRow.consentVersion ?? TERMS_VERSION,
        acceptedBy: email,
        ip: ip.slice(0, 64),
        declaration: CONSENT_TEXT,
      },
    })

    await transaction.schoolSignup.delete({ where: { id: signupRow.id } })

    await transaction.schoolAuditLog.create({
      data: {
        actorType: 'SYSTEM',
        actorId: admin.id.toString(),
        action: 'SCHOOL_SELF_SIGNUP',
        schoolId: school.id,
        target: schoolName,
        meta: { adminEmail: email, schoolCode },
      },
    })

    return { schoolId: school.id, adminId: admin.id }
  })
}
