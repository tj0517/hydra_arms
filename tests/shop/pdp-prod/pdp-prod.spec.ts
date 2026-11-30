/**
 * Product page on a PRODUCTION build (HA-2.46). Run with: npm run test:pdp-prod
 *
 * Before HA-2.46 every /sklep/<id> answered 500 on Vercel ("Failed to load external module
 * jsdom … ERR_REQUIRE_ESM"); a local production build reproduces it under the
 * no-require-esm variant (playwright.pdp-prod.config.ts). `next dev` never showed it.
 *
 * 314001 carries the seed description (supabase/seed.sql, HA-2.46 D2): BaseLinker-style
 * inline styles, a "Dane techniczne:" label + table (both removed by sanitizeDescription),
 * an nbsp-only paragraph and a list.
 */
import { test, expect } from '@playwright/test'
import { dismissCookies } from '../fixtures'

const WITH_DESCRIPTION = 314001
const WITHOUT_DESCRIPTION = 200001 // seed bulk, description NULL
const VARIANT = process.env.PDP_PROD_VARIANT ?? 'normal'

test.describe(`/sklep/[id] on next start (${VARIANT})`, () => {
  test('server answers 200 with the cleaned description already in the HTML', async ({ request }) => {
    const res = await request.get(`/sklep/${WITH_DESCRIPTION}`)
    expect(res.status()).toBe(200)
    const html = await res.text()
    // The rendered block only: the RSC payload further down carries the raw product prop
    // (escaped JSON data, not markup), which still contains the supplier's inline styles.
    const block = html.match(/class="shop-description[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? ''
    expect(block).toContain('Siatka celownicza z podświetleniem')
    expect(block).not.toMatch(/style=|class=|<table|Dane techniczne/)
  })

  test('product without a description answers 200', async ({ request }) => {
    const res = await request.get(`/sklep/${WITHOUT_DESCRIPTION}`)
    expect(res.status()).toBe(200)
  })

  test('description is visible, without inline styles, label or table', async ({ page }) => {
    await dismissCookies(page)
    const res = await page.goto(`/sklep/${WITH_DESCRIPTION}`, { waitUntil: 'domcontentloaded' })
    expect(res?.status()).toBe(200)

    const desc = page.locator('.shop-description')
    await desc.scrollIntoViewIfNeeded()
    await page.waitForTimeout(2000) // scroll-triggered GSAP reveal
    await expect(desc).toBeVisible()
    await expect(desc).toContainText('Siatka celownicza z podświetleniem')
    await expect(desc).toContainText('Bębny regulacji 1/4 MOA z resetem zera')
    await expect(desc.locator('li')).toHaveCount(3)
    await expect(desc).not.toContainText('Dane techniczne')
    await expect(desc).not.toContainText('520 g') // table row
    await expect(desc.locator('[style], [class], table, script')).toHaveCount(0)

    await page.screenshot({ path: `.playwright-mcp/ha-2.46-pdp-${VARIANT}.png` })
  })
})
