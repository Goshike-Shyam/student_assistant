import { createHash } from 'crypto'
import { NextRequest } from 'next/server'
import { cacheIncr, cacheDecr, cacheExpire, cacheGet, cacheDel, cacheSet, KEY } from './cache/provider'
import { normaliseAdmissionNo } from '@/lib/school-student-id'

// ── Config — change limits here only ─────
export const RATE_LIMITS = {
  RESEARCH: {
    perChild: 5,
    perIp: 5,
    window: 86400, // 24h in seconds
    label: 'AI prompts',
  },
  PRACTICE: {
    perChild: 5,
    perIp: 5,
    window: 86400,
    label: 'practice tests',
  },
  PODCAST: {
    perChild: 2,
    perIp: 2,
    window: 86400,
    label: 'podcast generations',
  },
  SCHOOL_LOGIN: {
    perChild: 10,
    perIp: 10,
    window: 900,
    label: 'school login attempts',
  },
  JOIN_INFO: {
    perIp: 60,
    window: 600,
  },
  JOIN_SUBMIT: {
    perIp: 10,
    perSchool: 100,
    window: 3600,
  },
  STUDENT_SCHOOL_LOGIN: {
    perIp: 10,
    perSchoolAdmission: 10,
    window: 900,
  },
  SCHOOL_SIGNUP: {
    perIp: 5,
    perEmail: 3,
    ipWindow: 3600,
    emailWindow: 86400,
  },
  SCHOOL_VERIFY: {
    perIp: 20,
    window: 3600,
  },
  SCHOOL_LEAD: {
    perIp: 5,
    window: 3600,
  },
  SCHOOL_LINK: {
    perUser: 5,
    window: 86400,
  },
  SCHOOL_BRAND: {
    perIp: 60,
    window: 600,
  },
  SCHOOL_FORGOT: {
    perIp: 5,
    perEmail: 3,
    ipWindow: 3600,
    emailWindow: 86400,
  },
  SCHOOL_EXPORT: {
    perAdmin: 10,
    window: 3600,
  },
  SCHOOL_REPORT_REFRESH: {
    perAdmin: 30,
    window: 3600,
  },
  SESSION_REVOKE: {
    perAccount: 10,
    window: 3600,
  },
} as const

export type RateLimitFeature = 'RESEARCH' | 'PRACTICE' | 'PODCAST' | 'SCHOOL_LOGIN'

export interface RateLimitResult {
  allowed: boolean
  childCount?: number
  ipCount?: number
  childLimit?: number
  ipLimit?: number
  retryAfterSecs?: number
  blockedBy?: 'child' | 'ip'
  message?: string
}

// ── Extract real client IP ────────────────
function extractIP(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return req.headers.get('x-real-ip') ?? 'unknown'
}

export function getClientIp(req: NextRequest): string {
  return extractIP(req)
}

function sanitiseIP(ip: string): string {
  return ip.replace(/[^a-zA-Z0-9.:_-]/g, '_').slice(0, 45)
}

const childKey = (feature: RateLimitFeature, childId: string) => KEY.rlChild(feature, childId)
const ipKey = (feature: RateLimitFeature, ip: string) => KEY.rlIp(feature, ip)

async function checkAndIncrement(key: string, limit: number, window: number): Promise<{ count: number; allowed: boolean }> {
  const count = await cacheIncr(key)

  // cacheIncr returns 0 when redis unavailable — fail open
  if (count === 0) return { count: 0, allowed: true }

  if (count === 1) {
    await cacheExpire(key, window).catch(() => {})
  }

  return { count, allowed: count <= limit }
}

export async function checkRateLimit(req: NextRequest, feature: RateLimitFeature, childId: string): Promise<RateLimitResult> {
  const limits = RATE_LIMITS[feature]
  const ip = extractIP(req)
  const childRateKey = childKey(feature, childId)
  const ipRateKey = ipKey(feature, ip)
  const sanitisedIp = sanitiseIP(ip)

  try {
    console.log(
      '[RateLimit] Writing key:',
      childRateKey,
      '| childId type:',
      typeof childId,
      '| childId value:',
      childId,
    )

    await cacheSet(KEY.rlChildIpMap(feature, childId), sanitisedIp, limits.window).catch(() => {})

    const [childResult, ipResult] = await Promise.all([
      checkAndIncrement(childRateKey, limits.perChild, limits.window),
      checkAndIncrement(ipRateKey, limits.perIp, limits.window),
    ])

    if (!childResult.allowed) {
      // rollback ip increment best-effort
      await cacheDecr(ipRateKey).catch(() => {})
      return {
        allowed: false,
        blockedBy: 'child',
        childCount: childResult.count,
        childLimit: limits.perChild,
        retryAfterSecs: limits.window,
        message: `You have used all ${limits.perChild} ${limits.label} for today. Your limit resets in 24 hours.`,
      }
    }

    if (!ipResult.allowed) {
      return {
        allowed: false,
        blockedBy: 'ip',
        ipCount: ipResult.count,
        ipLimit: limits.perIp,
        retryAfterSecs: limits.window,
        message: `Daily limit reached for your network. Please try again in 24 hours.`,
      }
    }

    return {
      allowed: true,
      childCount: childResult.count,
      ipCount: ipResult.count,
      childLimit: limits.perChild,
      ipLimit: limits.perIp,
    }
  } catch (err) {
    console.error('[RateLimit] Cache error — failing open:', err)
    return { allowed: true }
  }
}

export async function checkSchoolLoginRateLimit(req: NextRequest, email: string): Promise<RateLimitResult> {
  const ip = extractIP(req)
  const pair = `${sanitiseIP(ip)}:${email.trim().toLowerCase().replace(/[^a-z0-9@._+-]/g, '_')}`
  const limits = RATE_LIMITS.SCHOOL_LOGIN
  const key = KEY.rlChild('SCHOOL_LOGIN', pair)

  try {
    const count = await cacheIncr(key)
    if (count === 0) return { allowed: true }
    if (count === 1) await cacheExpire(key, limits.window)
    if (count > limits.perChild) {
      return {
        allowed: false,
        childCount: count,
        childLimit: limits.perChild,
        retryAfterSecs: limits.window,
        message: 'Too many login attempts. Try again in 15 minutes.',
      }
    }
    return { allowed: true, childCount: count, childLimit: limits.perChild }
  } catch (error) {
    console.error('[RateLimit] School login cache error — failing open:', error)
    return { allowed: true }
  }
}

async function checkPublicRateLimit(
  key: string,
  limit: number,
  window: number,
): Promise<RateLimitResult> {
  const count = await cacheIncr(key)
  if (count === 0) return { allowed: true }
  if (count === 1) await cacheExpire(key, window)
  return {
    allowed: count <= limit,
    ipCount: count,
    ipLimit: limit,
    retryAfterSecs: window,
  }
}

export async function checkJoinInfoRateLimit(req: NextRequest): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.JOIN_INFO
  const ip = sanitiseIP(extractIP(req))
  return checkPublicRateLimit(`sa:rl:JOIN_INFO:ip:${ip}`, limits.perIp, limits.window)
}

export async function checkJoinSubmitIpRateLimit(req: NextRequest): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.JOIN_SUBMIT
  const ip = sanitiseIP(extractIP(req))
  return checkPublicRateLimit(`sa:rl:JOIN_SUBMIT:ip:${ip}`, limits.perIp, limits.window)
}

export async function checkJoinSubmitSchoolRateLimit(
  schoolId: string | bigint,
): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.JOIN_SUBMIT
  return checkPublicRateLimit(
    `sa:rl:JOIN_SUBMIT:school:${schoolId.toString()}`,
    limits.perSchool,
    limits.window,
  )
}

export async function checkStudentSchoolLoginRateLimit(
  req: NextRequest,
  schoolCode: string,
  admissionNo: string,
): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.STUDENT_SCHOOL_LOGIN
  const ip = sanitiseIP(extractIP(req))
  const pair = `${schoolCode.trim().toUpperCase()}:${normaliseAdmissionNo(admissionNo)}`
    .replace(/[^a-zA-Z0-9:_-]/g, '_')
    .slice(0, 100)
  const ipResult = await checkPublicRateLimit(
    `sa:rl:STUDENT_SCHOOL_LOGIN:ip:${ip}`,
    limits.perIp,
    limits.window,
  )
  if (!ipResult.allowed) return ipResult

  const pairResult = await checkPublicRateLimit(
    `sa:rl:STUDENT_SCHOOL_LOGIN:school-admission:${pair}`,
    limits.perSchoolAdmission,
    limits.window,
  )
  return pairResult.allowed
    ? { allowed: true, ipCount: ipResult.ipCount, ipLimit: limits.perIp }
    : pairResult
}

async function checkPublicRateLimitFailOpen(
  key: string,
  limit: number,
  window: number,
): Promise<RateLimitResult> {
  try {
    return await checkPublicRateLimit(key, limit, window)
  } catch (error) {
    console.error('[RateLimit] Public school endpoint cache error — failing open:', error)
    return { allowed: true }
  }
}

export async function checkSchoolSignupRateLimit(
  req: NextRequest,
  email: string,
): Promise<RateLimitResult> {
  const ip = sanitiseIP(extractIP(req))
  const emailHash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  const limits = RATE_LIMITS.SCHOOL_SIGNUP
  const [ipResult, emailResult] = await Promise.all([
    checkPublicRateLimitFailOpen(
      `sa:rl:SCHOOL_SIGNUP:ip:${ip}`,
      limits.perIp,
      limits.ipWindow,
    ),
    checkPublicRateLimitFailOpen(
      `sa:rl:SCHOOL_SIGNUP:email:${emailHash}`,
      limits.perEmail,
      limits.emailWindow,
    ),
  ])
  return ipResult.allowed && emailResult.allowed
    ? { allowed: true }
    : { allowed: false, retryAfterSecs: Math.max(ipResult.retryAfterSecs ?? 0, emailResult.retryAfterSecs ?? 0) }
}

export async function checkSchoolVerifyRateLimit(req: NextRequest): Promise<RateLimitResult> {
  const ip = sanitiseIP(extractIP(req))
  const limits = RATE_LIMITS.SCHOOL_VERIFY
  return checkPublicRateLimitFailOpen(
    `sa:rl:SCHOOL_VERIFY:ip:${ip}`,
    limits.perIp,
    limits.window,
  )
}

export async function checkSchoolLeadRateLimit(req: NextRequest): Promise<RateLimitResult> {
  const ip = sanitiseIP(extractIP(req))
  const limits = RATE_LIMITS.SCHOOL_LEAD
  return checkPublicRateLimitFailOpen(
    `sa:rl:SCHOOL_LEAD:ip:${ip}`,
    limits.perIp,
    limits.window,
  )
}

export async function checkStudentSchoolLinkRateLimit(userId: string): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.SCHOOL_LINK
  return checkPublicRateLimitFailOpen(
    `sa:rl:SCHOOL_LINK:user:${createHash('sha256').update(userId).digest('hex')}`,
    limits.perUser,
    limits.window,
  )
}

export async function checkSchoolBrandRateLimit(req: NextRequest): Promise<RateLimitResult> {
  const ip = sanitiseIP(extractIP(req))
  const limits = RATE_LIMITS.SCHOOL_BRAND
  return checkPublicRateLimitFailOpen(
    `sa:rl:SCHOOL_BRAND:ip:${ip}`,
    limits.perIp,
    limits.window,
  )
}

export async function checkSchoolForgotRateLimit(req: NextRequest, email: string): Promise<RateLimitResult> {
  const ip = sanitiseIP(extractIP(req))
  const emailHash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  const limits = RATE_LIMITS.SCHOOL_FORGOT
  const [ipResult, emailResult] = await Promise.all([
    checkPublicRateLimitFailOpen(
      `sa:rl:SCHOOL_FORGOT:ip:${ip}`,
      limits.perIp,
      limits.ipWindow,
    ),
    checkPublicRateLimitFailOpen(
      `sa:rl:SCHOOL_FORGOT:email:${emailHash}`,
      limits.perEmail,
      limits.emailWindow,
    ),
  ])
  return ipResult.allowed && emailResult.allowed
    ? { allowed: true }
    : { allowed: false, retryAfterSecs: Math.max(ipResult.retryAfterSecs ?? 0, emailResult.retryAfterSecs ?? 0) }
}

async function checkSchoolAdminRateLimit(
  feature: 'SCHOOL_EXPORT' | 'SCHOOL_REPORT_REFRESH',
  adminId: string | bigint,
): Promise<RateLimitResult> {
  const limits = RATE_LIMITS[feature]
  return checkPublicRateLimitFailOpen(
    `sa:rl:${feature}:admin:${adminId.toString()}`,
    limits.perAdmin,
    limits.window,
  )
}

export async function checkSchoolExportRateLimit(adminId: string | bigint): Promise<RateLimitResult> {
  return checkSchoolAdminRateLimit('SCHOOL_EXPORT', adminId)
}

export async function checkSchoolReportRefreshRateLimit(adminId: string | bigint): Promise<RateLimitResult> {
  return checkSchoolAdminRateLimit('SCHOOL_REPORT_REFRESH', adminId)
}

export async function checkSessionRevokeRateLimit(accountKey: string): Promise<RateLimitResult> {
  const limits = RATE_LIMITS.SESSION_REVOKE
  const accountHash = createHash('sha256').update(accountKey).digest('hex')
  return checkPublicRateLimitFailOpen(
    `sa:rl:SESSION_REVOKE:account:${accountHash}`,
    limits.perAccount,
    limits.window,
  )
}

export async function getRateLimitUsage(feature: RateLimitFeature, childId: string, req: NextRequest) {
  const ip = extractIP(req)
  try {
    const [c, i] = await Promise.all([
      cacheGet<number>(childKey(feature, childId)),
      cacheGet<number>(ipKey(feature, ip)),
    ])
    return { childCount: c ?? 0, ipCount: i ?? 0 }
  } catch {
    return { childCount: 0, ipCount: 0 }
  }
}

export async function resetRateLimit(feature: RateLimitFeature, childId: string): Promise<void> {
  console.log(
    '[RateLimit] Deleting key:',
    KEY.rlChild(feature, childId),
    '| childId type:',
    typeof childId,
    '| childId value:',
    childId,
  )
  await cacheDel(KEY.rlChild(feature, childId)).catch(console.error)
}
