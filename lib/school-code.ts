import { randomInt } from 'crypto'
import { prisma } from '@/lib/prismaClient'

const SCHOOL_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const SCHOOL_CODE_RETRIES = 20

function createCandidate(): string {
  let code = 'SCH'
  for (let index = 0; index < 6; index += 1) {
    code += SCHOOL_CODE_CHARS[randomInt(SCHOOL_CODE_CHARS.length)]
  }
  return code
}

export async function generateSchoolCode(): Promise<string> {
  for (let attempt = 0; attempt < SCHOOL_CODE_RETRIES; attempt += 1) {
    const candidate = createCandidate()
    const existing = await prisma.school.findUnique({
      where: { schoolCode: candidate },
      select: { id: true },
    })
    if (!existing) return candidate
  }
  throw new Error('Could not generate a unique school code')
}
