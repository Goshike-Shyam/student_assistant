import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { executeLink, queueForPlatform, rejectLinkRequest } from '@/lib/school-link'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await context.params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (typeof body.approve !== 'boolean' || (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 300))) {
    return NextResponse.json({ error: 'Invalid decision' }, { status: 400 })
  }
  const requestId = BigInt(id)
  const linkRequest = await prisma.schoolLinkRequest.findFirst({
    where: { id: requestId, schoolId: guarded.context.schoolId, status: 'PENDING_SCHOOL' },
    include: { school: { select: { name: true } } },
  })
  if (!linkRequest) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const actor = { type: 'SCHOOL_ADMIN' as const, id: guarded.context.adminId.toString() }
  if (!body.approve) {
    const rejected = await rejectLinkRequest({
      requestId,
      schoolId: guarded.context.schoolId,
      actor,
      note: body.note as string | undefined,
    })
    return rejected ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (linkRequest.userType === 'student') {
    if (typeof body.sectionId !== 'string' || !/^\d+$/.test(body.sectionId)) {
      return NextResponse.json({ error: 'Choose a section before approving this student.' }, { status: 400 })
    }
    const activeYear = await prisma.academicYear.findFirst({
      where: { schoolId: guarded.context.schoolId, status: 'ACTIVE' },
      select: { id: true },
    })
    const section = activeYear ? await prisma.schoolSection.findFirst({
      where: { id: BigInt(body.sectionId), schoolId: guarded.context.schoolId, academicYearId: activeYear.id },
      select: { id: true },
    }) : null
    if (!section) return NextResponse.json({ error: 'Choose a section from the active academic year.' }, { status: 400 })
  }
  try {
    if (linkRequest.hasPaidPlan) {
      const queued = await queueForPlatform(requestId, guarded.context.schoolId, guarded.context.adminId, body.note as string | undefined)
      if (!queued) return NextResponse.json({ error: 'Request is no longer pending' }, { status: 409 })
      return NextResponse.json({
        pending: true,
        message: 'This user has a personal plan; a platform administrator will decide.',
      }, { status: 202 })
    }
    await executeLink(
      requestId,
      {
        sectionId: typeof body.sectionId === 'string' ? BigInt(body.sectionId) : undefined,
        mode: 'KEEP_BOTH',
      },
      actor,
    )
    return NextResponse.json({ ok: true })
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String((error as { code: unknown }).code) : ''
    const status = code === 'ROLLOVER_IN_PROGRESS' ? 409 : code === 'NOT_FOUND' ? 404 : 400
    return NextResponse.json({
      ...(code === 'ROLLOVER_IN_PROGRESS' ? {
        code,
        message: 'Your school is updating its academic year. Please try again later.',
      } : { error: error instanceof Error ? error.message : 'Unable to process the request.' }),
    }, { status })
  }
}
