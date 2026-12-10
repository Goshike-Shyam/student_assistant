import { expect, test } from '@playwright/test'
import { decodeAdminSession, encodeAdminSession } from '../lib/admin-session-token'
import { isSessionTimestampRevoked } from '../lib/session-revocation-rules'

test.beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = 'session-reset-admin-token-test-secret'
})

test.describe('session revocation timestamp rules', () => {
  test('allows sessions when no revocation timestamp exists', () => {
    expect(isSessionTimestampRevoked(undefined, 0)).toBe(false)
    expect(isSessionTimestampRevoked(100, 0)).toBe(false)
  })

  test('revokes sessions issued before the account timestamp, including tokens without iat', () => {
    expect(isSessionTimestampRevoked(99, 100)).toBe(true)
    expect(isSessionTimestampRevoked(undefined, 100)).toBe(true)
    expect(isSessionTimestampRevoked(Number.NaN, 100)).toBe(true)
  })

  test('keeps sessions issued at or after the account timestamp', () => {
    expect(isSessionTimestampRevoked(100, 100)).toBe(false)
    expect(isSessionTimestampRevoked(101, 100)).toBe(false)
  })
})

test('platform-admin session tokens are signed and reject modified claims', () => {
  const payload = {
    adminId: '42',
    role: 'SUPPORT',
    name: 'Test Admin',
    email: 'admin@example.test',
    iat: 100,
    exp: 200,
  }
  const token = encodeAdminSession(payload)
  expect(decodeAdminSession(token)).toEqual(payload)

  const [encoded, signature] = token.split('.')
  const modified = Buffer.from(JSON.stringify({ ...payload, role: 'SUPER_ADMIN' })).toString('base64url')
  expect(decodeAdminSession(`${modified}.${signature}`)).toBeNull()
  expect(decodeAdminSession(JSON.stringify(payload))).toBeNull()
})
