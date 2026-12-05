// tests/e2e/auth.spec.ts

import { test, expect } from '@playwright/test'
import {
  loginAsStudent,
  loginAsParent,
  loginAsTeacher,
  loginAsAdmin,
} from './helpers/auth'

test.describe('Authentication', () => {

  test('student login → dashboard', async ({
    page
  }) => {
    await loginAsStudent(page)
    await expect(page).toHaveURL(/dashboard/)
    await expect(
      page.locator('text=Welcome')
    ).toBeVisible()
  })

  test('parent login → parent dashboard',
  async ({ page }) => {
    await loginAsParent(page)
    await expect(page).toHaveURL(
      /parent\/dashboard/)
  })

  test('teacher login → teacher dashboard',
  async ({ page }) => {
    await loginAsTeacher(page)
    await expect(page).toHaveURL(
      /teacher\/dashboard/)
  })

  test('admin login → admin dashboard',
  async ({ page }) => {
    await loginAsAdmin(page)
    await expect(page).toHaveURL(
      /admin\/dashboard/)
  })

  test('portal isolation — student cookie cannot access admin',
  async ({ page }) => {
    await loginAsStudent(page)
    // Try to navigate to admin:
    await page.goto('/admin/dashboard')
    // Must redirect to admin login:
    await expect(page).toHaveURL(
      /admin\/login/)
    // Must NOT show admin content:
    await expect(
      page.locator('text=Admin Dashboard')
    ).not.toBeVisible()
  })

  test('portal isolation — no cookie redirects to login',
  async ({ page }) => {
    // No login — direct to protected route:
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login/)
  })

  test('landing page loads for unauthenticated user',
  async ({ page }) => {
    await page.goto('/')
    await expect(
      page.locator('text=Veda AI')
    ).toBeVisible()
    await expect(
      page.locator('text=Start free')
    ).toBeVisible()
  })

})