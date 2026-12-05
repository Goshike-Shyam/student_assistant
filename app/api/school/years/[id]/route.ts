import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

interface RouteContext { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (body.activate !== true) return NextResponse.json({ error: 'Set activate to true to activate a year' }, { status: 400 })
  try {
    const yearId = BigInt(id)
    const year = await prisma.$transaction(async (tx) => {
      const target = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: guarded.context.schoolId } })
      if (!target) return null
      await tx.academicYear.updateMany({
        where: { schoolId: guarded.context.schoolId, status: 'ACTIVE', id: { not: yearId } },
        data: { status: 'ARCHIVED' },
      })
      const updated = await tx.academicYear.updateMany({
        where: { id: yearId, schoolId: guarded.context.schoolId },
        data: { status: 'ACTIVE' },
      })
      if (updated.count !== 1) throw new Error('Academic year changed during activation')
      return tx.academicYear.findFirst({ where: { id: yearId, schoolId: guarded.context.schoolId } })
    })
    if (!year) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'ACADEMIC_YEAR_ACTIVATED', target: id })
    return NextResponse.json({ ...year, id: year.id.toString(), schoolId: undefined })
  } catch (error) {
    return schoolApiError(error, 'school/years PATCH')
  }
}
