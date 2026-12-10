import { Prisma } from '@prisma/client'
import { redis } from '@/lib/cache/provider'
import { logSchoolAudit } from '@/lib/school-audit'
import { prisma } from '@/lib/prismaClient'
import { isSessionTimestampRevoked } from '@/lib/session-revocation-rules'

export type SessionAccountType = 'user' | 'teacher' | 'admin' | 'school_admin'
export type SessionRevocationActorType = 'PLATFORM_ADMIN' | 'SCHOOL_ADMIN' | 'SELF' | 'SYSTEM'

export interface SessionRevocationActor {
  type: SessionRevocationActorType
  id: string
}

interface SessionRevocationEntry {
  validAfter: number
  expiresAt: number
}

const SESSION_REVOCATION_TTL_SECONDS = 90_000
const EMPTY_CACHE_TTL_SECONDS = 300
const localCache = new Map<string, SessionRevocationEntry>()

function getLocalTtlMs(): number {
  const configured = Number.parseInt(process.env.SESSION_L1_TTL_MS ?? '', 10)
  return Number.isFinite(configured) && configured >= 0 ? configured : 30_000
}

function parseAccountKey(key: string): { type: SessionAccountType; id: string } | null {
  const separator = key.indexOf(':')
  if (separator <= 0) return null
  const type = key.slice(0, separator)
  const id = key.slice(separator + 1)
  if (!id || !['user', 'teacher', 'admin', 'school_admin'].includes(type)) return null
  if (type !== 'user' && !/^\d+$/.test(id)) return null
  return { type: type as SessionAccountType, id }
}

function cacheLocally(key: string, validAfter: number): void {
  const ttl = getLocalTtlMs()
  if (ttl > 0) {
    localCache.set(key, { validAfter, expiresAt: Date.now() + ttl })
  }
}

function parseCachedValue(value: string | number): number {
  if (value === 'none') return 0
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0
}

async function readDatabaseTimestamp(
  account: { type: SessionAccountType; id: string },
): Promise<{ validAfter: number; schoolId: bigint | null }> {
  const accountId = account.type === 'user' ? account.id : BigInt(account.id)
  let rows: Array<{ sessions_valid_after: Date | null; school_id: bigint | null }>
  switch (account.type) {
    case 'user':
      rows = await prisma.$queryRaw(Prisma.sql`
        SELECT sessions_valid_after, school_id
        FROM "User"
        WHERE id = ${accountId}
        LIMIT 1
      `)
      break
    case 'teacher':
      rows = await prisma.$queryRaw(Prisma.sql`
        SELECT sessions_valid_after, school_id
        FROM teachers
        WHERE id = ${accountId}
        LIMIT 1
      `)
      break
    case 'admin':
      rows = await prisma.$queryRaw(Prisma.sql`
        SELECT sessions_valid_after, NULL::BIGINT AS school_id
        FROM admins
        WHERE id = ${accountId}
        LIMIT 1
      `)
      break
    case 'school_admin':
      rows = await prisma.$queryRaw(Prisma.sql`
        SELECT sessions_valid_after, school_id
        FROM school_admins
        WHERE id = ${accountId}
        LIMIT 1
      `)
      break
  }
  const timestamp = rows[0]?.sessions_valid_after
  return {
    validAfter: timestamp ? Math.floor(timestamp.getTime() / 1000) : 0,
    schoolId: rows[0]?.school_id ?? null,
  }
}

export async function getValidAfter(key: string): Promise<number> {
  const account = parseAccountKey(key)
  if (!account) return 0

  const now = Date.now()
  const localEntry = localCache.get(key)
  if (localEntry && localEntry.expiresAt > now && getLocalTtlMs() > 0) {
    return localEntry.validAfter
  }
  localCache.delete(key)

  const redisKey = `sa:sva:${key}`
  if (redis) {
    try {
      const cached = await redis.get<string | number>(redisKey)
      if (cached !== null) {
        const validAfter = parseCachedValue(cached)
        cacheLocally(key, validAfter)
        return validAfter
      }
    } catch {
      console.warn('[session-revocation] Redis lookup failed; failing open')
      return 0
    }
  }

  try {
    const result = await readDatabaseTimestamp(account)
    if (redis) {
      try {
        await redis.set(redisKey, result.validAfter === 0 ? 'none' : String(result.validAfter), {
          ex: EMPTY_CACHE_TTL_SECONDS,
        })
      } catch {
        console.warn('[session-revocation] Redis cache write failed')
      }
    }
    cacheLocally(key, result.validAfter)
    return result.validAfter
  } catch {
    console.warn('[session-revocation] Database lookup failed; failing open')
    return 0
  }
}

export async function isSessionRevoked(
  type: SessionAccountType,
  id: string,
  iatSeconds: number | undefined,
): Promise<boolean> {
  const validAfter = await getValidAfter(`${type}:${id}`)
  return isSessionTimestampRevoked(iatSeconds, validAfter)
}

async function updateAccountTimestamp(
  type: SessionAccountType,
  id: string,
): Promise<{ schoolId: bigint | null }> {
  const accountId = type === 'user' ? id : BigInt(id)
  let rows: Array<{ school_id: bigint | null }>
  switch (type) {
    case 'user':
      rows = await prisma.$queryRaw(Prisma.sql`
        UPDATE "User"
        SET sessions_valid_after = now()
        WHERE id = ${accountId}
        RETURNING school_id
      `)
      break
    case 'teacher':
      rows = await prisma.$queryRaw(Prisma.sql`
        UPDATE teachers
        SET sessions_valid_after = now()
        WHERE id = ${accountId}
        RETURNING school_id
      `)
      break
    case 'admin':
      rows = await prisma.$queryRaw(Prisma.sql`
        UPDATE admins
        SET sessions_valid_after = now()
        WHERE id = ${accountId}
        RETURNING NULL::BIGINT AS school_id
      `)
      break
    case 'school_admin':
      rows = await prisma.$queryRaw(Prisma.sql`
        UPDATE school_admins
        SET sessions_valid_after = now()
        WHERE id = ${accountId}
        RETURNING school_id
      `)
      break
  }
  return { schoolId: rows[0]?.school_id ?? null }
}

export async function revokeSessions(
  type: SessionAccountType,
  id: string,
  options: { actor: SessionRevocationActor; reason: string },
): Promise<{ ok: boolean }> {
  const key = `${type}:${id}`
  const redisKey = `sa:sva:${key}`
  let databaseUpdated = false
  let schoolId: bigint | null = null

  try {
    const updated = await updateAccountTimestamp(type, id)
    databaseUpdated = true
    schoolId = updated.schoolId
  } catch {
    console.warn('[session-revocation] Database update failed')
  }

  const validAfter = Math.floor(Date.now() / 1000)
  let redisUpdated = false
  if (redis) {
    try {
      await redis.set(redisKey, String(validAfter), { ex: SESSION_REVOCATION_TTL_SECONDS })
      redisUpdated = true
    } catch {
      console.warn('[session-revocation] Redis update failed')
    }
  }
  localCache.delete(key)

  logSchoolAudit({
    actorType: options.actor.type === 'PLATFORM_ADMIN'
      ? 'PLATFORM_ADMIN'
      : options.actor.type === 'SCHOOL_ADMIN'
        ? 'SCHOOL_ADMIN'
        : 'SYSTEM',
    actorId: options.actor.id,
    schoolId,
    action: 'SESSIONS_REVOKED',
    meta: { type, reason: options.reason.slice(0, 200) },
  })

  return { ok: databaseUpdated || redisUpdated }
}
