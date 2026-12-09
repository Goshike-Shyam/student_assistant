import { NextRequest, NextResponse } from 'next/server'
import {
  checkJoinSubmitIpRateLimit,
  checkJoinSubmitSchoolRateLimit,
} from '@/lib/rate-limit'
import {
  joinTeacher,
  resolveJoinTarget,
  SchoolJoinError,
  type JoinTeacherInput,
} from '@/lib/school-join'
import { schoolJoinErrorResponse } from '@/lib/school-join-response'

export const dynamic = 'force-dynamic'

function isBody(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export async function POST(request: NextRequest) {
  const ipLimit = await checkJoinSubmitIpRateLimit(request)
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: 'Too many join attempts. Please try again later.' }, {
      status: 429,
      headers: { 'Retry-After': String(ipLimit.retryAfterSecs ?? 3600) },
    })
  }

  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!isBody(parsed)) throw new Error('Invalid body')
    body = parsed
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (typeof body.website === 'string' && body.website.length > 0) {
    return NextResponse.json({ ok: true }, { status: 201 })
  }

  const input: JoinTeacherInput = {
    token: typeof body.token === 'string' ? body.token : undefined,
    schoolCode: typeof body.schoolCode === 'string' ? body.schoolCode : undefined,
    name: typeof body.name === 'string' ? body.name : '',
    email: typeof body.email === 'string' ? body.email : '',
    mobile: typeof body.mobile === 'string' ? body.mobile : undefined,
    password: typeof body.password === 'string' ? body.password : '',
  }

  try {
    const target = await resolveJoinTarget({
      token: input.token,
      schoolCode: input.schoolCode,
      role: 'TEACHER',
    })
    const schoolLimit = await checkJoinSubmitSchoolRateLimit(target.school.id)
    if (!schoolLimit.allowed) {
      return NextResponse.json({ error: 'Too many join attempts. Please try again later.' }, {
        status: 429,
        headers: { 'Retry-After': String(schoolLimit.retryAfterSecs ?? 3600) },
      })
    }

    await joinTeacher(input, target)
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    if (error instanceof SchoolJoinError) {
      console.error('[POST /api/join/teacher] Join rejected:', error.code)
    } else {
      console.error('[POST /api/join/teacher] Join failed:', error)
    }
    return schoolJoinErrorResponse(error)
  }
}
