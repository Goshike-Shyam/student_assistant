import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { updateItems, type RolloverAction } from '@/lib/school-rollover'

export async function PATCH(request: NextRequest) {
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
  if (!Array.isArray(body.userIds) || !body.userIds.every((id) => typeof id === 'string') ||
    !['PROMOTE', 'REPEAT', 'LEAVE'].includes(String(body.action)) ||
    (body.toSectionId !== undefined && typeof body.toSectionId !== 'string')) {
    return NextResponse.json({ error: 'Invalid student plan changes' }, { status: 400 })
  }
  try {
    const result = await updateItems({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
      userIds: body.userIds,
      action: body.action as RolloverAction,
      toSectionId: body.toSectionId as string | undefined,
    })
    return NextResponse.json(result)
  } catch (error) {
    return schoolApiError(error, 'school/rollover items PATCH')
  }
}
