import { prisma } from '@/lib/prismaClient'

export interface SchoolAuditInput {
  actorType: 'PLATFORM_ADMIN' | 'SCHOOL_ADMIN' | 'SYSTEM'
  actorId?: string | null
  action: string
  schoolId?: bigint | string | null
  target?: string | null
  meta?: Record<string, unknown> | null
}

export function logSchoolAudit(entry: SchoolAuditInput): void {
  try {
    void prisma.schoolAuditLog
      .create({
        data: {
          actorType: entry.actorType,
          actorId: entry.actorId?.slice(0, 40) ?? null,
          action: entry.action.slice(0, 60),
          schoolId: entry.schoolId == null ? null : BigInt(entry.schoolId),
          target: entry.target?.slice(0, 100) ?? null,
          meta: entry.meta as object | undefined,
        },
      })
      .catch((error: unknown) => {
        console.error('[SchoolAudit] Failed to record audit entry:', error)
      })
  } catch (error) {
    console.error('[SchoolAudit] Failed to queue audit entry:', error)
  }
}
