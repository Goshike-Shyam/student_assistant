import 'dotenv/config'
import { randomUUID } from 'crypto'
import { expect, test } from '@playwright/test'
import axe from 'axe-core'
import { prisma } from '@/lib/prismaClient'
import { DEFAULT_TRIAL_DAYS, DEFAULT_TRIAL_SEAT_CAP } from '@/lib/school-config'

test('public schools page shows configured trial limits without prices', async ({ page }) => {
  await page.goto('/schools')

  await expect(page.getByRole('heading', { name: 'AI learning for your whole school' })).toBeVisible()
  await expect(page.getByText(`${DEFAULT_TRIAL_DAYS} days`, { exact: false }).first()).toBeVisible()
  await expect(page.getByText(`${DEFAULT_TRIAL_SEAT_CAP} students`, { exact: false }).first()).toBeVisible()
  await expect(page.getByText('Coming soon', { exact: true })).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Start a free school trial' }).first()).toHaveAttribute('href', '/schools/start')

  const bodyText = await page.locator('body').innerText()
  expect(bodyText).not.toMatch(/\$\s?\d|\b\d+(?:\.\d{2})?\s*\/\s*(?:month|year)\b/i)

  await page.addScriptTag({ content: axe.source })
  const audit = await page.evaluate(async () => {
    const axeWindow = window as Window & { axe?: typeof axe }
    if (!axeWindow.axe) throw new Error('axe-core did not load')
    return axeWindow.axe.run(document)
  })
  expect(audit.violations.map(({ id, impact, description }) => ({ id, impact, description }))).toEqual([])
})

test('school signup form shows client-side validation errors', async ({ page }) => {
  await page.goto('/schools/start')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await expect(page.getByText('Choose at least one board.')).toBeVisible()
  await expect(page.getByText('Consent is required to register this school.')).toBeVisible()
})

test('school signup honeypot and too-fast submissions return the generic response', async ({ request }) => {
  const genericMessage = 'If this email can be used, we have sent a confirmation link. It expires in 48 hours.'
  const baseBody = {
    schoolName: 'Example School',
    city: '',
    boards: ['CBSE'],
    adminName: 'School Admin',
    email: 'school-signup-test@example.invalid',
    password: 'password1',
    consent: true,
    formStartedAt: Date.now() - 1000,
  }
  const honeypotResponse = await request.post('/api/schools/signup', {
    data: { ...baseBody, formStartedAt: Date.now() - 5000, honeypot: 'filled' },
  })
  const timeTrapResponse = await request.post('/api/schools/signup', { data: baseBody })

  expect(honeypotResponse.status()).toBe(200)
  expect(await honeypotResponse.json()).toEqual({ ok: true, message: genericMessage })
  expect(timeTrapResponse.status()).toBe(200)
  expect(await timeTrapResponse.json()).toEqual({ ok: true, message: genericMessage })
})

test('school signup rejects a weak password', async ({ request }) => {
  const response = await request.post('/api/schools/signup', {
    data: {
      schoolName: 'Example School',
      city: '',
      boards: ['CBSE'],
      adminName: 'School Admin',
      email: 'weak-password-test@example.invalid',
      password: 'password',
      consent: true,
      formStartedAt: Date.now() - 5000,
      honeypot: '',
    },
  })
  expect(response.status()).toBe(400)
  expect((await response.json()).errors.password).toContain('at least one letter and one number')
})

test('school signup rate limit triggers after three requests for one email', async ({ request }) => {
  test.skip(
    process.env.SCHOOL_BATCH4_RATE_LIMIT_E2E !== '1' ||
      !process.env.DATABASE_URL ||
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN ||
      process.env.DATABASE_URL.toLowerCase().includes('veda_prod'),
    'Requires an explicitly enabled non-production database and Redis',
  )

  const nonce = randomUUID()
  const email = `b4-rate-${nonce}@example.invalid`
  const school = await prisma.school.create({
    data: {
      name: 'Batch 4 rate limit test',
      schoolCode: `B4${nonce.replace(/-/g, '').slice(0, 10).toUpperCase()}`,
      boards: 'CBSE',
      status: 'TRIAL',
    },
    select: { id: true },
  })
  try {
    await prisma.schoolAdmin.create({
      data: { schoolId: school.id, name: 'Batch 4 test admin', email },
    })
    const headers = { 'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 200) + 1}` }
    const data = {
      schoolName: 'Batch 4 test school',
      city: '',
      boards: ['CBSE'],
      adminName: 'Batch 4 test admin',
      email,
      password: 'test-password-123',
      consent: true,
      formStartedAt: Date.now() - 5000,
      honeypot: '',
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await request.post('/api/schools/signup', { data, headers })
      expect(response.status()).toBe(200)
    }
    const limited = await request.post('/api/schools/signup', { data, headers })
    expect(limited.status()).toBe(429)
  } finally {
    await prisma.school.delete({ where: { id: school.id } })
  }
})

test('opening a school verification link does not consume it before confirmation', async ({ page }) => {
  let verifyCalls = 0
  await page.route('**/api/schools/verify', async (route) => {
    verifyCalls += 1
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, message: 'This confirmation link is invalid or has expired.' }),
    })
  })
  await page.goto(`/schools/verify/${'a'.repeat(64)}`)
  await expect(page.getByRole('heading', { name: 'Confirm your school' })).toBeVisible()
  expect(verifyCalls).toBe(0)

  await page.getByRole('button', { name: 'Confirm school' }).click()
  await expect(page.getByText('This confirmation link is invalid or has expired.', { exact: true })).toBeVisible()
  expect(verifyCalls).toBe(1)
})
