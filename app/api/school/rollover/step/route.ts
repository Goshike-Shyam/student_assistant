import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { executeStep } from '@/lib/school-rollover'

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rawBody = await request.text()
  let body: Record<string, unknown> = {}
  if (rawBody.trim()) {
    try {
      const value: unknown = JSON.parse(rawBody)
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
      body = value as Record<string, unknown>
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
  }
  try {
    return NextResponse.json(await executeStep({
      schoolId: guarded.context.schoolId,
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
      confirm: typeof body.confirm === 'string' ? body.confirm : undefined,
      planHash: typeof body.planHash === 'string' ? body.planHash : undefined,
    }))
  } catch (error) {
    const status = (error as { status?: number }).status
    const code = (error as { code?: string }).code
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Rollover step failed', ...(code ? { code } : {}) },
      { status: status ?? 500 },
    )
  }
}
