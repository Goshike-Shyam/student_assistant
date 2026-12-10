import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { retryFailed } from '@/lib/school-rollover'

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  try {
    return NextResponse.json(await retryFailed({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
    }))
  } catch (error) {
    return schoolApiError(error, 'school/rollover retry POST')
  }
}
