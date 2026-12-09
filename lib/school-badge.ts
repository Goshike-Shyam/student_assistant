import 'server-only'
import { prisma } from '@/lib/prismaClient'
import {
  getCachedSchoolBadge,
  setCachedSchoolBadge,
  type CachedSchoolBadge,
} from '@/lib/cache/session-cache'

export async function getSchoolBadge(schoolId: string | bigint): Promise<CachedSchoolBadge | null> {
  const cached = await getCachedSchoolBadge(schoolId)
  if (cached) return cached
  const school = await prisma.school.findUnique({
    where: { id: BigInt(schoolId) },
    select: { name: true, logoUrl: true },
  })
  if (!school) return null
  await setCachedSchoolBadge(schoolId, school)
  return school
}
