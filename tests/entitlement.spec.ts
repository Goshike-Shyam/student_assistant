import { expect, test } from '@playwright/test'
import { evaluateAccess } from '@/lib/entitlement'

const now = new Date('2026-12-04T00:00:00.000Z')
const activePersonal = { status: 'ACTIVE', trialEndsAt: null }
const expiredPersonal = { status: 'TRIAL', trialEndsAt: '2026-12-03T00:00:00.000Z' }
const validSchool = {
  id: '18',
  name: 'North School',
  status: 'TRIAL',
  licence: { plan: 'TRIAL', trialEndsAt: '2026-12-05T00:00:00.000Z', endsAt: null },
}
const expiredSchool = {
  id: '18',
  name: 'North School',
  status: 'ACTIVE',
  licence: { plan: 'LICENCE', trialEndsAt: null, endsAt: '2026-12-03T00:00:00.000Z' },
}

test('active personal subscription is allowed through PERSONAL', () => {
  expect(evaluateAccess({ now, personal: activePersonal })).toMatchObject({
    allowed: true,
    source: 'PERSONAL',
  })
})

test('expired personal subscription is blocked', () => {
  expect(evaluateAccess({ now, personal: expiredPersonal })).toMatchObject({
    allowed: false,
    source: 'NONE',
    reason: 'PERSONAL_EXPIRED',
  })
})

test('valid school licence takes precedence over expired personal subscription', () => {
  expect(evaluateAccess({ now, school: validSchool, personal: expiredPersonal })).toMatchObject({
    allowed: true,
    source: 'SCHOOL',
  })
})

test('expired school falls back to active personal subscription', () => {
  expect(evaluateAccess({ now, school: expiredSchool, personal: activePersonal })).toMatchObject({
    allowed: true,
    source: 'PERSONAL',
  })
})

test('expired school and personal subscription are blocked as school expired', () => {
  expect(evaluateAccess({ now, school: expiredSchool, personal: expiredPersonal })).toMatchObject({
    allowed: false,
    source: 'NONE',
    reason: 'SCHOOL_EXPIRED',
  })
})

test('suspended school falls back to personal subscription', () => {
  expect(evaluateAccess({
    now,
    school: { ...validSchool, status: 'SUSPENDED' },
    personal: activePersonal,
  })).toMatchObject({ allowed: true, source: 'PERSONAL' })
})

test('override ALLOW beats expired school and personal subscriptions', () => {
  expect(evaluateAccess({
    now,
    override: { mode: 'ALLOW' },
    school: expiredSchool,
    personal: expiredPersonal,
  })).toMatchObject({ allowed: true, source: 'OVERRIDE_ALLOW' })
})

test('override DENY beats valid school and personal subscriptions', () => {
  expect(evaluateAccess({
    now,
    override: { mode: 'DENY' },
    school: validSchool,
    personal: activePersonal,
  })).toMatchObject({ allowed: false, source: 'OVERRIDE_DENY', reason: 'OVERRIDE_DENY' })
})

test('revoked and expired overrides are ignored', () => {
  const revoked = evaluateAccess({
    now,
    override: { mode: 'DENY', revokedAt: '2026-12-01T00:00:00.000Z' },
    personal: activePersonal,
  })
  const expired = evaluateAccess({
    now,
    override: { mode: 'DENY', expiresAt: '2026-12-03T00:00:00.000Z' },
    personal: activePersonal,
  })
  expect(revoked).toMatchObject({ allowed: true, source: 'PERSONAL' })
  expect(expired).toMatchObject({ allowed: true, source: 'PERSONAL' })
})
