import { NextRequest, NextResponse } from 'next/server'
import { logSchoolAudit } from '@/lib/school-audit'
import { requirePlatformAdmin, parsePositiveId } from '@/lib/admin-school-api'
import {
  cancelDraft,
  executeStep,
  getStatus,
  planRollover,
  reportCsv,
  retryFailed,
  updateItems,
  type RolloverAction,
} from '@/lib/school-rollover'

type RouteContext = { params: Promise<{ id: string; action?: string[] }> }

async function getContext(context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return { response: access.response } as const
  const { id, action = [] } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return { response: NextResponse.json({ error: 'School not found' }, { status: 404 }) } as const
  const actor = { type: 'PLATFORM_ADMIN' as const, id: access.session.adminId }
  return { schoolId, actor, action } as const
}

async function readJson(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json()
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch {
    return null
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  const access = await getContext(context)
  if ('response' in access) return access.response
  if (access.action.length === 0) {
    return NextResponse.json(await getStatus({ schoolId: access.schoolId, actor: access.actor }))
  }
  if (access.action.length === 2 && access.action[1] === 'report.csv' && /^\d+$/.test(access.action[0])) {
    const csv = await reportCsv({ schoolId: access.schoolId, rolloverId: BigInt(access.action[0]) })
    if (csv === null) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="school-rollover-${access.action[0]}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  }
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await getContext(context)
  if ('response' in access) return access.response
  const body = await readJson(request)
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  try {
    if (access.action.length === 0) {
      const newYear = body.newYear
      if (!newYear || typeof newYear !== 'object' || Array.isArray(newYear)) {
        return NextResponse.json({ error: 'Provide new-year details' }, { status: 400 })
      }
      const year = newYear as Record<string, unknown>
      if (typeof year.label !== 'string' || typeof year.startDate !== 'string' || typeof year.endDate !== 'string' ||
        typeof body.topGrade !== 'number' || (body.carryTeachers !== undefined && typeof body.carryTeachers !== 'boolean')) {
        return NextResponse.json({ error: 'Invalid rollover plan' }, { status: 400 })
      }
      const result = await planRollover({
        schoolId: access.schoolId,
        actor: access.actor,
        newYear: { label: year.label, startDate: year.startDate, endDate: year.endDate },
        topGrade: body.topGrade,
        carryTeachers: body.carryTeachers as boolean | undefined,
        sectionMap: body.sectionMap as Record<string, string> | undefined,
      })
      logSchoolAudit({
        actorType: access.actor.type,
        actorId: access.actor.id,
        schoolId: access.schoolId,
        action: 'SCHOOL_ROLLOVER_PLANNED',
        target: result.id,
      })
      return NextResponse.json(result, { status: 201 })
    }
    if (access.action.length === 1 && access.action[0] === 'step') {
      return NextResponse.json(await executeStep({
        schoolId: access.schoolId,
        actor: access.actor,
        confirm: typeof body.confirm === 'string' ? body.confirm : undefined,
        planHash: typeof body.planHash === 'string' ? body.planHash : undefined,
      }))
    }
    if (access.action.length === 1 && access.action[0] === 'retry') {
      const result = await retryFailed({ schoolId: access.schoolId, actor: access.actor })
      logSchoolAudit({
        actorType: access.actor.type,
        actorId: access.actor.id,
        schoolId: access.schoolId,
        action: 'SCHOOL_ROLLOVER_RETRIED',
        target: result.id,
      })
      return NextResponse.json(result)
    }
  } catch (error) {
    const status = (error as { status?: number }).status
    const code = (error as { code?: string }).code
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Rollover request failed', ...(code ? { code } : {}) },
      { status: status ?? 500 },
    )
  }
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const access = await getContext(context)
  if ('response' in access) return access.response
  if (access.action.length !== 1 || access.action[0] !== 'items') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const body = await readJson(request)
  if (!body || !Array.isArray(body.userIds) || !body.userIds.every((id) => typeof id === 'string') ||
    !['PROMOTE', 'REPEAT', 'LEAVE'].includes(String(body.action))) {
    return NextResponse.json({ error: 'Invalid student plan changes' }, { status: 400 })
  }
  try {
    const result = await updateItems({
      schoolId: access.schoolId,
      actor: access.actor,
      userIds: body.userIds,
      action: body.action as RolloverAction,
      toSectionId: typeof body.toSectionId === 'string' ? body.toSectionId : undefined,
    })
    logSchoolAudit({
      actorType: access.actor.type,
      actorId: access.actor.id,
      schoolId: access.schoolId,
      action: 'SCHOOL_ROLLOVER_PLAN_UPDATED',
    })
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Plan update failed' }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const access = await getContext(context)
  if ('response' in access) return access.response
  if (access.action.length > 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const result = await cancelDraft({ schoolId: access.schoolId, actor: access.actor })
    logSchoolAudit({
      actorType: access.actor.type,
      actorId: access.actor.id,
      schoolId: access.schoolId,
      action: 'SCHOOL_ROLLOVER_CANCELLED',
    })
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Rollover cancellation failed' }, { status: 400 })
  }
}
