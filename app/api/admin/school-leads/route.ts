import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requirePlatformAdmin, parsePositiveId } from '@/lib/admin-school-api'
import { logSchoolAudit } from '@/lib/school-audit'

const LEAD_STATUSES = ['NEW', 'CONTACTED', 'WON', 'LOST'] as const

export async function GET(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  try {
    const idParam = request.nextUrl.searchParams.get('id')
    const id = idParam ? parsePositiveId(idParam) : null
    if (idParam && !id) return NextResponse.json({ error: 'Invalid lead id' }, { status: 400 })
    const leads = await prisma.schoolLead.findMany({
      where: id ? { id } : undefined,
      orderBy: { createdAt: 'desc' },
    })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'SCHOOL_LEADS_VIEWED',
      meta: { count: leads.length },
    })
    return NextResponse.json({
      leads: leads.map((lead) => ({
        ...lead,
        id: lead.id.toString(),
        schoolId: lead.schoolId?.toString() ?? null,
        createdAt: lead.createdAt.toISOString(),
        updatedAt: lead.updatedAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error('[GET /api/admin/school-leads] Failed:', error)
    return NextResponse.json({ error: 'Failed to load school leads' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? parsePositiveId(body.id) : null
  const data: { status?: (typeof LEAD_STATUSES)[number]; notes?: string | null } = {}
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !LEAD_STATUSES.includes(body.status as (typeof LEAD_STATUSES)[number])) {
      return NextResponse.json({ error: 'Invalid lead status' }, { status: 400 })
    }
    data.status = body.status as (typeof LEAD_STATUSES)[number]
  }
  if (body.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== 'string') {
      return NextResponse.json({ error: 'Invalid notes' }, { status: 400 })
    }
    const notes = typeof body.notes === 'string' ? body.notes.trim() : null
    if (notes && notes.length > 500) return NextResponse.json({ error: 'Notes must be 500 characters or fewer' }, { status: 400 })
    data.notes = notes || null
  }
  if (!id || !Object.keys(data).length) {
    return NextResponse.json({ error: 'A lead id and an update are required' }, { status: 400 })
  }

  try {
    const lead = await prisma.schoolLead.update({ where: { id }, data })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'SCHOOL_LEAD_UPDATED',
      schoolId: lead.schoolId,
      target: lead.schoolName,
      meta: { leadId: lead.id.toString(), ...data },
    })
    return NextResponse.json({
      lead: {
        ...lead,
        id: lead.id.toString(),
        schoolId: lead.schoolId?.toString() ?? null,
        createdAt: lead.createdAt.toISOString(),
        updatedAt: lead.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025') {
      return NextResponse.json({ error: 'School lead not found' }, { status: 404 })
    }
    console.error('[PATCH /api/admin/school-leads] Failed:', error)
    return NextResponse.json({ error: 'Failed to update school lead' }, { status: 500 })
  }
}
