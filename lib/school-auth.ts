import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { COOKIE_NAMES, getDailySessionExpiry, getDailySessionMaxAge } from '@/lib/session-config'
import { isSessionRevoked } from '@/lib/session-revocation'

export interface SchoolSessionPayload {
  sub: string
  schoolId: string
  role: 'school_admin'
  iat?: number
}

function getSecret(): Uint8Array {
  const secret = process.env.SCHOOL_AUTH_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SCHOOL_AUTH_SECRET must be configured in production')
    }
    return new TextEncoder().encode('development-only-school-auth-secret-change-me')
  }
  if (secret.length < 32) {
    throw new Error('SCHOOL_AUTH_SECRET must be at least 32 characters')
  }
  return new TextEncoder().encode(secret)
}

export async function createSchoolSession(adminId: string | bigint, schoolId: string | bigint): Promise<void> {
  const token = await new SignJWT({
    schoolId: schoolId.toString(),
    role: 'school_admin',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(adminId.toString())
    .setIssuedAt()
    .setExpirationTime(getDailySessionExpiry())
    .sign(getSecret())

  const jar = await cookies()
  jar.set(COOKIE_NAMES.school, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: getDailySessionMaxAge(),
    path: '/',
  })
}

export async function getSchoolSession(): Promise<SchoolSessionPayload | null> {
  const secret = getSecret()
  const jar = await cookies()
  const token = jar.get(COOKIE_NAMES.school)?.value
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    if (
      typeof payload.sub !== 'string' ||
      !/^\d+$/.test(payload.sub) ||
      typeof payload.schoolId !== 'string' ||
      !/^\d+$/.test(payload.schoolId) ||
      payload.role !== 'school_admin'
    ) {
      return null
    }
    if (await isSessionRevoked('school_admin', payload.sub, payload.iat)) return null
    return {
      sub: payload.sub,
      schoolId: payload.schoolId,
      role: 'school_admin',
      ...(typeof payload.iat === 'number' ? { iat: payload.iat } : {}),
    }
  } catch {
    return null
  }
}

export async function clearSchoolSession(): Promise<void> {
  const jar = await cookies()
  jar.delete(COOKIE_NAMES.school)
}

export async function requireSchoolSession(): Promise<SchoolSessionPayload | null> {
  return getSchoolSession()
}
