/** HA-3.18 — audit 26 on a production build: no P24 placeholder frame, credit line unchanged. */
import { test, expect } from '@playwright/test'
import * as path from 'path'
import * as fs from 'fs'

const SHOTS = path.resolve(process.cwd(), '.playwright-mcp')
fs.mkdirSync(SHOTS, { recursive: true })

for (const url of ['/', '/sklep', '/kontakt']) {
  test(`${url}: footer without the payment-marks placeholder, credit line unchanged`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('hydra_cookie_consent', '{}'))
    await page.goto(url)
    const footer = page.locator('footer')
    await expect(footer).toBeAttached()
    await expect(page.getByTestId('p24-payment-marks')).toHaveCount(0)
    await expect(footer.getByText('[ metody płatności ]')).toHaveCount(0)
    const credit = footer.getByText('[ REALIZACJA ... ]', { exact: true })
    await expect(credit).toHaveCount(1)
    if (url === '/') {
      await credit.scrollIntoViewIfNeeded()
      await page.waitForTimeout(2000)
      await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-footer-prod-build-1440.png') })
    }
  })
}
