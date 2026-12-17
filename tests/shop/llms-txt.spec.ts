/**
 * HA-3.10 — /llms.txt is served as plain text and linked from the footer.
 * The text itself is covered by src/lib/shop/__tests__/llmsTxt.test.ts.
 *
 * Run: HYDRA_TEST_PORT=3101 npx playwright test tests/shop/llms-txt.spec.ts
 */
import { test, expect } from '@playwright/test'

test('/llms.txt is UTF-8 plain text with an H1, a description and links', async ({ request }) => {
  const res = await request.get('/llms.txt')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('text/plain; charset=utf-8')

  const body = await res.text()
  expect(body).toMatch(/^# \S/)
  expect(body).toMatch(/^> \S/m)
  expect(body.match(/^- \[[^\]]+\]\(https?:\/\/[^)]+\)/gm)?.length ?? 0).toBeGreaterThanOrEqual(5)
  expect(body).not.toMatch(/undefined|null/)
})

test('footer: llms.txt is the last legal link', async ({ page }) => {
  // Not /o-nas: its random readout fails hydration, so React replaces the DOM mid-test (docs/deferred-tasks.md).
  await page.goto('/regulamin')
  const link = page.locator('footer a[href="/llms.txt"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveText('[ llms.txt ]')
  await expect(link.locator('xpath=preceding-sibling::a[1]')).toHaveAttribute('href', '/polityka-wsk')
  await expect(link.locator('xpath=following-sibling::*')).toHaveCount(0)
})
