// tests/e2e/student-flows.spec.ts

import { test, expect } from '@playwright/test'
import { loginAsStudent }
  from './helpers/auth'

test.describe('Student core flows', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsStudent(page)
  })

  test('dashboard loads with metrics',
  async ({ page }) => {
    const metricCards = page.locator('[data-testid="metric-card"]')
    await expect(metricCards.first()).toBeVisible()
    await expect(metricCards).toHaveCount(2)
    // At least 2 metric cards visible
  })

  test('research page — submit query',
  async ({ page }) => {
    await page.goto('/research')
    await expect(page).toHaveURL(/research/)

    // Select a subject:
    await page.selectOption(
      '[data-testid="subject-select"]',
      { index: 1 })

    // Type a query:
    await page.fill(
      '[data-testid="query-input"]',
      'Explain photosynthesis briefly')

    // Mock the Gemini API response
    // (avoid real AI cost in tests):
    await page.route(
      '**/api/student/research**',
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            response: 'Test response: Photosynthesis is the process by which plants convert sunlight into food.',
            remainingQueries: 4,
          })
        })
      })

    await page.click(
      '[data-testid="submit-query"]')

    // Response should appear:
    await expect(
      page.locator(
        '[data-testid="ai-response"]')
    ).toBeVisible({ timeout: 15_000 })
  })

  test('practice — generate test',
  async ({ page }) => {
    await page.goto('/practice')
    await expect(page).toHaveURL(/practice/)

    // Mock practice API:
    await page.route(
      '**/api/student/practice**',
      async route => {
        await route.fulfill({
          status: 200,
          body: JSON.stringify({
            questions: [
              {
                id: 1,
                question: 'Test question?',
                type: 'MCQ',
                options: ['A','B','C','D'],
                correctAnswer: 'A',
                explanation: 'Test explanation',
                marks: 1,
              }
            ]
          })
        })
      })

    await page.click(
      '[data-testid="generate-practice"]')

    await expect(
      page.locator(
        '[data-testid="practice-question"]')
        .first()
    ).toBeVisible({ timeout: 15_000 })
  })

  test('settings — response language saves',
  async ({ page }) => {
    await page.goto('/settings')
    await page.selectOption(
      '#response-language', 'hi')
    await page.click(
      '[data-testid="save-settings"]')
    await expect(
      page.locator('text=saved').or(
      page.locator('text=Saved'))
    ).toBeVisible({ timeout: 5_000 })
  })

  test('progress hub loads metrics',
  async ({ page }) => {
    await page.goto('/progress')
    await expect(
      page.locator(
        'text=Avg Time Spent')
    ).toBeVisible()
  })

})