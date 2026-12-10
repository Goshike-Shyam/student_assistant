import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { reportCsv } from '@/lib/school-rollover'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await context.params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const csv = await reportCsv({ schoolId: guarded.context.schoolId, rolloverId: BigInt(id) })
    if (csv === null) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="school-rollover-${id}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('[school/rollover report GET]', error)
    return NextResponse.json({ error: 'Failed to generate rollover report' }, { status: 500 })
  }
}
