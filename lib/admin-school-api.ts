import { NextResponse } from 'next/server'
import { getAdminSession, type AdminSessionPayload } from '@/lib/admin-auth'

export async function requirePlatformAdmin(): Promise<
  { session: AdminSessionPayload; response?: never } | { session?: never; response: NextResponse }
> {
  const session = await getAdminSession()
  if (!session) {
    return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  return { session }
}

export function parsePositiveId(value: string): bigint | null {
  if (!/^[1-9]\d*$/.test(value)) return null
  try {
    return BigInt(value)
  } catch {
    return null
  }
}

export function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  if (typeof value !== 'string') return undefined
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? undefined : parsed
}
