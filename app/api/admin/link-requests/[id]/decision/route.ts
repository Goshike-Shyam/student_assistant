import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requirePlatformAdmin } from '@/lib/admin-school-api'
import { executeLink, rejectLinkRequest } from '@/lib/school-link'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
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
  const mode = body.mode
  const note = typeof body.note === 'string' ? body.note.trim() : ''
  if (!['KEEP_BOTH', 'SCHOOL_REPLACES', 'REJECT'].includes(String(mode)) ||
    (note.length > 300) ||
    ((mode === 'SCHOOL_REPLACES' || mode === 'REJECT') && !note)) {
    return NextResponse.json({ error: 'Choose a decision and provide a note for this outcome.' }, { status: 400 })
  }
  const requestId = BigInt(id)
  const linkRequest = await prisma.schoolLinkRequest.findFirst({
    where: { id: requestId, status: 'PENDING_PLATFORM' },
    select: { id: true, schoolId: true, userType: true, sectionId: true },
  })
  if (!linkRequest) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const actor = { type: 'PLATFORM_ADMIN' as const, id: access.session.adminId }
  try {
    if (mode === 'REJECT') {
      const rejected = await rejectLinkRequest({ requestId, actor, note })
      return rejected ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    let sectionId = linkRequest.sectionId ?? undefined
    if (typeof body.sectionId === 'string' && /^\d+$/.test(body.sectionId)) {
      sectionId = BigInt(body.sectionId)
    }
    await executeLink(requestId, {
      mode: mode as 'KEEP_BOTH' | 'SCHOOL_REPLACES',
      sectionId,
    }, actor)
    await prisma.schoolLinkRequest.updateMany({
      where: { id: requestId, status: 'APPROVED' },
      data: { platformDecidedBy: BigInt(access.session.adminId), platformDecidedAt: new Date(), platformNote: note || null },
    })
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
