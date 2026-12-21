/** HA-3.18 — audit 7 and 11: consent is remembered on every page and reload; the window is opaque. */
import { test, expect } from '@playwright/test'
import * as path from 'path'
import { SHOTS, waitLoader } from './helpers'

test('accepted consent: no banner on /o-nas, / and /kontakt, by URL and after reload', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/regulamin')
  await waitLoader(page)
  const banner = page.locator('.cookies-banner')
  await expect(banner).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'AKCEPTUJ WSZYSTKIE' }).click()
  await expect(banner).toBeHidden()
  for (const url of ['/o-nas', '/', '/kontakt']) {
    for (const step of ['open', 'reload']) {
      if (step === 'open') await page.goto(url)
      else await page.reload()
      await waitLoader(page)
      await page.waitForTimeout(2000) // banner mounts after 800 ms; /o-nas re-renders after #418
      await expect(banner, `${url} ${step}`).toBeHidden()
    }
  }
})

test('cookie window has an opaque background', async ({ page }) => {
  await page.goto('/')
  await waitLoader(page)
  const win = page.locator('.cookies-banner > div.relative').first()
  await expect(win).toBeVisible({ timeout: 10_000 })
  const bg = await win.evaluate((e) => getComputedStyle(e).backgroundColor)
  expect(bg).toBe('rgb(6, 8, 6)')
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-cookies-1440.png') })
})
