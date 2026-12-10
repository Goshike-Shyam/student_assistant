import { Resend } from 'resend'
import { prisma } from '@/lib/prismaClient'
import type { SchoolEmailType } from '@/lib/emails/templates'

export interface SendSchoolEmailInput {
  type: SchoolEmailType
  to: string
  schoolId?: bigint | null
  dedupeKey: string
  subject: string
  html: string
  text: string
}

export type SchoolEmailResult = 'SENT' | 'FAILED' | 'SKIPPED' | 'DUPLICATE'

function redactSensitiveText(value: string): string {
  return value
    .replace(/https?:\/\/\S+/gi, '[link omitted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[address omitted]')
}

export async function sendSchoolEmail(input: SendSchoolEmailInput): Promise<SchoolEmailResult> {
  try {
    const inserted = await prisma.schoolEmailLog.createMany({
      data: [{
        schoolId: input.schoolId ?? null,
        type: input.type,
        toEmail: input.to.slice(0, 255),
        dedupeKey: input.dedupeKey.slice(0, 120),
        status: 'FAILED',
      }],
      skipDuplicates: true,
    })
    if (inserted.count === 0) return 'DUPLICATE'

    if (input.to.trim().toLowerCase().endsWith('.invalid')) {
      await prisma.schoolEmailLog.update({
        where: { dedupeKey: input.dedupeKey.slice(0, 120) },
        data: { status: 'SKIPPED' },
      })
      return 'SKIPPED'
    }

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[school-email:dev] ${redactSensitiveText(input.text)}`)
        await prisma.schoolEmailLog.update({
          where: { dedupeKey: input.dedupeKey.slice(0, 120) },
          data: { status: 'SENT' },
        })
        return 'SENT'
      }
      await prisma.schoolEmailLog.update({
        where: { dedupeKey: input.dedupeKey.slice(0, 120) },
        data: { status: 'FAILED', error: 'Email provider is not configured' },
      })
      return 'FAILED'
    }

    const resend = new Resend(apiKey)
    const { error } = await resend.emails.send({
      from: process.env.EMAIL_FROM ?? 'onboarding@resend.dev',
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    })
    if (error) {
      await prisma.schoolEmailLog.update({
        where: { dedupeKey: input.dedupeKey.slice(0, 120) },
        data: { status: 'FAILED', error: 'Email provider rejected the message' },
      })
      return 'FAILED'
    }
    await prisma.schoolEmailLog.update({
      where: { dedupeKey: input.dedupeKey.slice(0, 120) },
      data: { status: 'SENT' },
    })
    return 'SENT'
  } catch (error) {
    console.error('[school-email] Delivery or logging failed')
    return 'FAILED'
  }
}
