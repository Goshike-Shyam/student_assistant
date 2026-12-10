import crypto from 'node:crypto'

export interface AdminSessionPayload {
  adminId: string
  role: string
  name: string
  email: string
  exp: number
  iat?: number
}

function getAdminSessionSecret(): string {
  const secret =
    process.env.ADMIN_SESSION_SECRET ??
    process.env.NEXTAUTH_SECRET ??
    process.env.STUDENT_SESSION_SECRET ??
    process.env.TEACHER_SESSION_SECRET ??
    process.env.SCHOOL_AUTH_SECRET
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('An admin session secret of at least 32 characters must be configured')
    }
    return 'development-only-admin-session-secret-change-me'
  }
  return secret
}

export function encodeAdminSession(payload: AdminSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = crypto.createHmac('sha256', getAdminSessionSecret()).update(encoded).digest('base64url')
  return `${encoded}.${signature}`
}

export function decodeAdminSession(token: string): Partial<AdminSessionPayload> | null {
  const [encoded, signature, extra] = token.split('.')
  if (!encoded || !signature || extra !== undefined) return null
  const expected = crypto.createHmac('sha256', getAdminSessionSecret()).update(encoded).digest()
  const provided = Buffer.from(signature, 'base64url')
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<AdminSessionPayload>
  } catch {
    return null
  }
}
