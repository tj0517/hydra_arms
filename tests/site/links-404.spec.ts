/** HA-3.18 — audit 6 and 8: Blog/Aktualności without posts land on /, unknown URLs get the Polish 404. */
import { test, expect } from '@playwright/test'
import * as path from 'path'
import { SHOTS, giveConsent, waitLoader } from './helpers'

test.beforeEach(async ({ page }) => { await giveConsent(page) })

for (const url of ['/blog', '/aktualnosci']) {
  test(`${url} without posts lands on the home page`, async ({ page }) => {
    const res = await page.request.get(url, { maxRedirects: 0 })
    expect(res.status(), 'temporary redirect').toBe(307)
    await page.goto(url)
    await expect(page).toHaveURL(/\/$/)
  })
}

test('a non-existent blog post still gives 404', async ({ page }) => {
  const res = await page.goto('/blog/nie-ma-takiego-wpisu')
  expect(res?.status()).toBe(404)
})

for (const url of ['/nie-ma-takiej', '/sklep/999999999']) {
  test(`${url}: Polish 404 inside the site layout`, async ({ page }) => {
    const res = await page.goto(url)
    expect(res?.status()).toBe(404)
    await waitLoader(page)
    const main = page.getByTestId('not-found')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Nie znaleziono strony')
    await expect(page.getByText('This page could not be found')).toHaveCount(0)
    await expect(page.locator('nav').first()).toBeVisible()
    await expect(page.locator('footer')).toBeAttached()
    await expect(main.getByRole('link', { name: 'STRONA GŁÓWNA' })).toHaveAttribute('href', '/')
    await expect(main.getByRole('link', { name: 'PRZEJDŹ DO SKLEPU' })).toHaveAttribute('href', '/sklep')
    if (url === '/nie-ma-takiej') {
      await page.waitForTimeout(1500)
      await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-404-1440.png') })
      await page.setViewportSize({ width: 375, height: 812 })
      await page.waitForTimeout(800)
      await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-404-375.png') })
    }
  })
}
