import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { generateSchoolCode } from '@/lib/school-code'
import { parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'

type RouteContext = { params: Promise<{ id: string }> }

function isSchoolCodeConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') return false
  const target = 'meta' in error && error.meta && typeof error.meta === 'object' && 'target' in error.meta
    ? error.meta.target
    : null
  return Array.isArray(target) ? target.includes('school_code') : String(target).includes('school_code')
}

export async function POST(_request: Request, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const { id } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return NextResponse.json({ error: 'Invalid school id' }, { status: 400 })

  try {
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true } })
    if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 })
    let schoolCode = ''
    for (let attempt = 0; attempt < 5; attempt += 1) {
      schoolCode = await generateSchoolCode()
      try {
        await prisma.school.update({ where: { id: schoolId }, data: { schoolCode } })
        break
      } catch (error) {
        if (!isSchoolCodeConflict(error) || attempt === 4) throw error
      }
    }
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'SCHOOL_CODE_REGENERATED',
      schoolId,
      target: school.name,
      meta: { schoolCode },
    })
    return NextResponse.json({ schoolCode })
  } catch (error) {
    console.error('[POST /api/admin/schools/:id/code] Failed:', error)
    return NextResponse.json({ error: 'Failed to regenerate school code' }, { status: 500 })
  }
}
