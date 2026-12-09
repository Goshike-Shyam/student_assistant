import { NextRequest, NextResponse } from 'next/server'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { SchoolReportInputError, updateSafetyReview } from '@/lib/school-reports'

interface RouteContext {
  params: Promise<{ queryId: string }>
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { queryId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(queryId)) {
    return NextResponse.json({ error: 'Flag not found' }, { status: 404 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const input = body as Record<string, unknown>
  if (input.status !== 'REVIEWED' && input.status !== 'NEW') {
    return NextResponse.json({ error: 'Status must be REVIEWED or NEW' }, { status: 400 })
  }
  if (input.note !== undefined && input.note !== null && typeof input.note !== 'string') {
    return NextResponse.json({ error: 'Note must be text' }, { status: 400 })
  }
  const note = typeof input.note === 'string' ? input.note.trim() : null
  if (note && note.length > 300) return NextResponse.json({ error: 'Note must be at most 300 characters' }, { status: 400 })

  try {
    await updateSafetyReview(guarded.context.schoolId, guarded.context.adminId, queryId, input.status, note)
    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: guarded.context.adminId.toString(),
      schoolId: guarded.context.schoolId,
      action: input.status === 'REVIEWED' ? 'SAFETY_FLAG_REVIEWED' : 'SAFETY_FLAG_REOPENED',
      target: queryId,
      meta: { status: input.status },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof SchoolReportInputError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    throw error
  }
}
