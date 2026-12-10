import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool, schoolBoards } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { invalidatePublicSchoolBrand } from '@/lib/school-brand-cache'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const school = await prisma.school.findUnique({
    where: { id: guarded.context.schoolId },
    select: { id: true, name: true, city: true, boards: true, logoUrl: true, openStudentJoin: true, openTeacherJoin: true, loginBrandingEnabled: true },
  })
  if (!school) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ...school, id: school.id.toString(), boards: schoolBoards(school.boards) })
}

export async function PATCH(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid')
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const data: {
    name?: string
    city?: string | null
    boards?: string
    openStudentJoin?: boolean
    openTeacherJoin?: boolean
    loginBrandingEnabled?: boolean
  } = {}
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 150) {
      return NextResponse.json({ error: 'Name must be 1-150 characters' }, { status: 400 })
    }
    data.name = body.name.trim()
  }
  if ('city' in body) {
    if (body.city !== null && (typeof body.city !== 'string' || body.city.trim().length > 100)) {
      return NextResponse.json({ error: 'City must be at most 100 characters' }, { status: 400 })
    }
    data.city = typeof body.city === 'string' && body.city.trim() ? body.city.trim() : null
  }
  if ('boards' in body) {
    const boards = Array.isArray(body.boards) ? body.boards : null
    const allowed = new Set(['CBSE', 'ICSE', 'STATE_BOARD', 'COMMON_CORE', 'OTHER'])
    if (!boards || !boards.every((board) => typeof board === 'string' && allowed.has(board))) {
      return NextResponse.json({ error: 'Boards must be selected from the supported list' }, { status: 400 })
    }
    data.boards = [...new Set(boards as string[])].join(',')
  }
  if ('openStudentJoin' in body) {
    if (typeof body.openStudentJoin !== 'boolean') {
      return NextResponse.json({ error: 'Student code joining must be true or false' }, { status: 400 })
    }
    data.openStudentJoin = body.openStudentJoin
  }
  if ('openTeacherJoin' in body) {
    if (typeof body.openTeacherJoin !== 'boolean') {
      return NextResponse.json({ error: 'Teacher code joining must be true or false' }, { status: 400 })
    }
    data.openTeacherJoin = body.openTeacherJoin
  }
  if ('loginBrandingEnabled' in body) {
    if (typeof body.loginBrandingEnabled !== 'boolean') {
      return NextResponse.json({ error: 'Login branding must be true or false' }, { status: 400 })
    }
    data.loginBrandingEnabled = body.loginBrandingEnabled
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'No valid profile fields provided' }, { status: 400 })
  }

  try {
    const school = await prisma.school.update({
      where: { id: guarded.context.schoolId },
      data,
      select: { id: true, name: true, city: true, boards: true, logoUrl: true, openStudentJoin: true, openTeacherJoin: true, loginBrandingEnabled: true },
    })
    if (data.name !== undefined || data.city !== undefined || data.boards !== undefined) {
      logSchoolAudit({
        actorType: 'SCHOOL_ADMIN',
        actorId: guarded.context.adminId.toString(),
        schoolId: guarded.context.schoolId,
        action: 'PROFILE_UPDATED',
        target: 'school',
      })
    }
    if ('openStudentJoin' in data || 'openTeacherJoin' in data) {
      logSchoolAudit({
        actorType: 'SCHOOL_ADMIN',
        actorId: guarded.context.adminId.toString(),
        schoolId: guarded.context.schoolId,
        action: 'JOIN_SETTINGS_UPDATED',
        target: 'school',
        meta: {
          ...(data.openStudentJoin !== undefined ? { openStudentJoin: data.openStudentJoin } : {}),
          ...(data.openTeacherJoin !== undefined ? { openTeacherJoin: data.openTeacherJoin } : {}),
        },
      })
    }
    if ('loginBrandingEnabled' in data || data.name !== undefined) {
      const schoolCode = await prisma.school.findUnique({
        where: { id: guarded.context.schoolId },
        select: { schoolCode: true },
      })
      if (schoolCode) await invalidatePublicSchoolBrand(schoolCode.schoolCode)
    }
    if ('loginBrandingEnabled' in data) {
      logSchoolAudit({
        actorType: 'SCHOOL_ADMIN',
        actorId: guarded.context.adminId.toString(),
        schoolId: guarded.context.schoolId,
        action: 'LOGIN_BRANDING_UPDATED',
        target: 'school',
        meta: { loginBrandingEnabled: data.loginBrandingEnabled },
      })
    }
    return NextResponse.json({ ...school, id: school.id.toString(), boards: schoolBoards(school.boards) })
  } catch (error) {
    return schoolApiError(error, 'school/profile PATCH')
  }
}
