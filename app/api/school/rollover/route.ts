import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { cancelDraft, getStatus, planRollover } from '@/lib/school-rollover'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  try {
    return NextResponse.json(await getStatus({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
    }))
  } catch (error) {
    return schoolApiError(error, 'school/rollover GET')
  }
}

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const newYear = body.newYear
  if (!newYear || typeof newYear !== 'object' || Array.isArray(newYear)) {
    return NextResponse.json({ error: 'Provide new-year details' }, { status: 400 })
  }
  const year = newYear as Record<string, unknown>
  if (typeof year.label !== 'string' || typeof year.startDate !== 'string' || typeof year.endDate !== 'string' ||
    typeof body.topGrade !== 'number' || (body.carryTeachers !== undefined && typeof body.carryTeachers !== 'boolean') ||
    (body.sectionMap !== undefined && (!body.sectionMap || typeof body.sectionMap !== 'object' || Array.isArray(body.sectionMap)))) {
    return NextResponse.json({ error: 'Invalid rollover plan' }, { status: 400 })
  }
  try {
    const preview = await planRollover({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
      newYear: { label: year.label, startDate: year.startDate, endDate: year.endDate },
      topGrade: body.topGrade,
      carryTeachers: body.carryTeachers as boolean | undefined,
      sectionMap: body.sectionMap as Record<string, string> | undefined,
    })
    return NextResponse.json(preview, { status: 201 })
  } catch (error) {
    return schoolApiError(error, 'school/rollover POST')
  }
}

export async function DELETE(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  try {
    return NextResponse.json(await cancelDraft({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
    }))
  } catch (error) {
    return schoolApiError(error, 'school/rollover DELETE')
  }
}
