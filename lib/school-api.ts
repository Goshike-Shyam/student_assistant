import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { SchoolRecordNotFoundError } from '@/lib/school-sync'

export function schoolApiError(error: unknown, route: string): NextResponse {
  if (error instanceof SchoolRecordNotFoundError) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return NextResponse.json({ error: 'A record with these values already exists' }, { status: 409 })
  }
  console.error(`[${route}] Failed:`, error)
  return NextResponse.json({ error: 'Request failed' }, { status: 500 })
}
