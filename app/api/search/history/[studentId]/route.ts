import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { authorizeStudentResource } from '@/lib/student-resource-auth'

export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{ studentId: string }>
}

function parseSourceMeta(meta: string) {
  try {
    const parsed = JSON.parse(meta)
    return {
      title: String(parsed?.title || 'Source'),
      publisher: parsed?.publisher ? String(parsed.publisher) : '',
      type: parsed?.type ? String(parsed.type) : 'website',
    }
  } catch {
    return { title: meta || 'Source', publisher: '', type: 'website' }
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { studentId } = await context.params
    const access = await authorizeStudentResource(studentId)
    if (!access.authorized) return access.response

    const limitValue = Number.parseInt(request.nextUrl.searchParams.get('limit') ?? '10', 10)
    const offsetValue = Number.parseInt(request.nextUrl.searchParams.get('offset') ?? '0', 10)
    const limit = Number.isFinite(limitValue) ? Math.max(1, Math.min(50, limitValue)) : 10
    const offset = Number.isFinite(offsetValue) ? Math.max(0, offsetValue) : 0

    const searches = await prisma.searchQuery.findMany({
      where: { studentId },
      include: {
        responses: {
          select: { response: true, resourceLinks: true, sourceLinks: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    })

    const payload = searches.map((search) => {
      const latestResponse = search.responses[0]
      const sourceLinks = latestResponse?.sourceLinks ?? []
      const metaLinks = latestResponse?.resourceLinks ?? []

      return {
        id: search.id,
        query: search.query,
        subject: search.subject,
        response: latestResponse?.response ?? '',
        sources: sourceLinks.map((url, index) => ({
          ...parseSourceMeta(metaLinks[index] ?? ''),
          url,
        })),
        createdAt: search.createdAt,
      }
    })

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[GET /api/search/history/:studentId] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
