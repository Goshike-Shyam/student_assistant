import type { Prisma } from '@prisma/client'
import {
  generateInviteToken,
  hashPassword,
  hashToken,
} from '@/lib/admin-auth'
import { sendTeacherVerificationEmail } from '@/lib/email'

export interface PreparedTeacherRegistration {
  passwordHash: string
  verifyToken: string
  tokenHash: string
  expiresAt: Date
}

export interface TeacherRegistrationFields {
  name: string
  email: string
  schoolName: string
  mobile?: string | null
  schoolId?: bigint | null
  schoolStatus?: string | null
  trialEndsAt: Date
}

export async function prepareTeacherRegistration(
  password: string,
): Promise<PreparedTeacherRegistration> {
  const verifyToken = generateInviteToken()
  return {
    passwordHash: await hashPassword(password),
    verifyToken,
    tokenHash: hashToken(verifyToken),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  }
}

export async function createTeacherWithVerification(
  tx: Prisma.TransactionClient,
  fields: TeacherRegistrationFields,
  prepared: PreparedTeacherRegistration,
) {
  const teacher = await tx.teacher.create({
    data: {
      name: fields.name,
      email: fields.email,
      passwordHash: prepared.passwordHash,
      schoolName: fields.schoolName,
      mobile: fields.mobile ?? null,
      isActive: true,
      emailVerified: false,
      trialEndsAt: fields.trialEndsAt,
      subscriptionStatus: 'TRIAL',
      schoolId: fields.schoolId ?? null,
      schoolStatus: fields.schoolStatus ?? null,
    },
  })

  await tx.teacherVerificationToken.create({
    data: {
      teacherId: teacher.id,
      tokenHash: prepared.tokenHash,
      expiresAt: prepared.expiresAt,
    },
  })

  return teacher
}

export async function sendTeacherVerification(
  email: string,
  name: string,
  token: string,
): Promise<boolean> {
  try {
    await sendTeacherVerificationEmail(email, name, token)
    return true
  } catch (error) {
    console.error('[teacher/registration] Verification email send failed:', error)
    return false
  }
}
