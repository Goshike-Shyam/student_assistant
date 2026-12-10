import { expect, test } from '@playwright/test'

test.describe('school Batch 6 public endpoints', () => {
  test('school notification cron rejects an invalid bearer token', async ({ request }) => {
    const response = await request.get('/api/cron/school-notifications', {
      headers: { Authorization: 'Bearer invalid-test-token' },
    })

    expect(response.status()).toBe(401)
  })

  test('school brand lookup rejects malformed codes before returning school data', async ({ request }) => {
    const response = await request.get('/api/schools/brand?code=not-a-school-code')

    expect(response.status()).toBe(400)
    await expect(response.json()).resolves.toEqual({ found: false })
  })
})
