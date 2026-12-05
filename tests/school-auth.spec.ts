import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

async function setCookie(context: BrowserContext, name: string, value: string) {
  await context.addCookies([{
    name,
    value,
    url: process.env.TEST_BASE_URL ?? 'http://localhost:3000',
    httpOnly: true,
    sameSite: 'Lax',
  }])
}

async function expectRedirect(page: Page, path: string, destination: string) {
  await page.goto(path)
  await expect(page).toHaveURL(new RegExp(`${destination.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\?.*)?$`))
}

test('school cookie cannot open platform or individual portals', async ({ context, page }) => {
  await setCookie(context, 'sa-school-session', 'not-a-valid-jwt')
  await expectRedirect(page, '/admin/schools', '/admin/login')
  await expectRedirect(page, '/teacher/dashboard', '/teacher/login')
  await expectRedirect(page, '/parent/dashboard', '/parent/login')
  await expectRedirect(page, '/dashboard', '/login')
})

test('other portal cookies cannot open the school portal', async ({ context, page }) => {
  const otherCookies = [
    ['sa-user-session', JSON.stringify({ userId: 'user-id', role: 'STUDENT', board: 'CBSE', exp: 9999999999 })],
    ['sa-teacher-session', 'eyJleHAiOjk5OTk5OTk5OTl9.signature'],
    ['sa-parent-session', 'eyJleHAiOjk5OTk5OTk5OTl9.signature'],
    ['sa-admin-session', JSON.stringify({ adminId: '1' })],
  ]
  for (const [name, value] of otherCookies) {
    await context.clearCookies()
    await setCookie(context, name, value)
    await expectRedirect(page, '/school/dashboard', '/school/login')
  }
})

test('school login and setup pages render labelled fields', async ({ page }) => {
  await page.goto('/school/login')
  await expect(page.getByRole('heading', { name: 'School administrator sign in' })).toBeVisible()
  await expect(page.getByLabel('Email address')).toBeVisible()
  await expect(page.locator('#school-password')).toBeVisible()

  await page.goto('/school/setup/test-token')
  await expect(page.getByRole('heading', { name: 'Set your school admin password' })).toBeVisible()
  await expect(page.locator('#new-password')).toBeVisible()
  await expect(page.locator('#confirm-password')).toBeVisible()
})

test('wrong school password returns the generic error', async ({ request }) => {
  test.skip(!process.env.SCHOOL_E2E_EMAIL, 'Set SCHOOL_E2E_EMAIL for school auth integration tests')
  const response = await request.post('/api/school/auth/login', {
    data: { email: process.env.SCHOOL_E2E_EMAIL, password: 'DefinitelyWrongPassword1' },
  })
  expect(response.status()).toBe(401)
  expect(await response.json()).toMatchObject({ error: 'Invalid email or password' })
})

test('suspended school admin cannot sign in', async ({ request }) => {
  test.skip(
    !process.env.SCHOOL_E2E_SUSPENDED_EMAIL || !process.env.SCHOOL_E2E_SUSPENDED_PASSWORD,
    'Set SCHOOL_E2E_SUSPENDED_EMAIL and SCHOOL_E2E_SUSPENDED_PASSWORD for suspended-school integration tests',
  )
  const response = await request.post('/api/school/auth/login', {
    data: {
      email: process.env.SCHOOL_E2E_SUSPENDED_EMAIL,
      password: process.env.SCHOOL_E2E_SUSPENDED_PASSWORD,
    },
  })
  expect(response.status()).toBe(403)
})

test('school profile ignores a caller-supplied schoolId', async ({ request }) => {
  test.skip(
    !process.env.SCHOOL_E2E_EMAIL ||
      !process.env.SCHOOL_E2E_PASSWORD ||
      !process.env.SCHOOL_E2E_EXPECTED_ID,
    'Set SCHOOL_E2E_EMAIL, SCHOOL_E2E_PASSWORD, and SCHOOL_E2E_EXPECTED_ID for integration tests',
  )
  const login = await request.post('/api/school/auth/login', {
    data: { email: process.env.SCHOOL_E2E_EMAIL, password: process.env.SCHOOL_E2E_PASSWORD },
  })
  expect(login.ok()).toBeTruthy()
  const response = await request.get('/api/school/me?schoolId=999999999')
  expect(response.ok()).toBeTruthy()
  const data = await response.json()
  expect(data.school.id).toBe(process.env.SCHOOL_E2E_EXPECTED_ID)
})

test('setup token works once and is rejected on reuse', async ({ request }) => {
  test.skip(!process.env.SCHOOL_E2E_SETUP_TOKEN, 'Set SCHOOL_E2E_SETUP_TOKEN to a fresh setup token')
  const first = await request.post('/api/school/auth/setup', {
    data: { token: process.env.SCHOOL_E2E_SETUP_TOKEN, password: 'SchoolSetupPassword9' },
  })
  expect(first.ok()).toBeTruthy()
  const reused = await request.post('/api/school/auth/setup', {
    data: { token: process.env.SCHOOL_E2E_SETUP_TOKEN, password: 'SchoolSetupPassword9' },
  })
  expect(reused.status()).toBe(400)
})
