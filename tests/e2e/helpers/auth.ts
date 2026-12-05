// tests/e2e/helpers/auth.ts

import { Page } from '@playwright/test'

export async function loginAsStudent(
  page: Page
) {
  await page.goto('/login')
  await page.fill('#email',
    process.env.TEST_STUDENT_EMAIL!)
  await page.fill('input[type="password"]',
    process.env.TEST_STUDENT_PASSWORD!)
  await page.click('button[type="submit"]')
  await page.waitForURL('**/dashboard',
    { timeout: 15_000 })
}

export async function loginAsParent(
  page: Page
) {
  await page.goto('/parent/login')
  await page.fill('#email',
    process.env.TEST_PARENT_EMAIL!)
  await page.fill('input[type="password"]',
    process.env.TEST_PARENT_PASSWORD!)
  await page.click('button[type="submit"]')
  await page.waitForURL(
    '**/parent/dashboard',
    { timeout: 15_000 })
}

export async function loginAsTeacher(
  page: Page
) {
  await page.goto('/teacher/login')
  await page.fill('#email',
    process.env.TEST_TEACHER_EMAIL!)
  await page.fill('input[type="password"]',
    process.env.TEST_TEACHER_PASSWORD!)
  await page.click('button[type="submit"]')
  await page.waitForURL(
    '**/teacher/dashboard',
    { timeout: 15_000 })
}

export async function loginAsAdmin(
  page: Page
) {
  await page.goto('/admin/login')
  await page.fill('#email',
    process.env.TEST_ADMIN_EMAIL!)
  await page.fill('input[type="password"]',
    process.env.TEST_ADMIN_PASSWORD!)
  await page.click('button[type="submit"]')
  await page.waitForURL(
    '**/admin/dashboard',
    { timeout: 15_000 })
}