/**
 * /sklep on a production build (HA-2.44) — run with `npm run test:shop-prod`.
 */
import { test, expect } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

test.describe('/sklep production build (HA-2.44)', () => {
  test('a sidebar filter click stays in-page and keeps the product area in view (1440×900)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      try {
        localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true }))
      } catch {}
      document.documentElement.setAttribute('data-cookies-ok', '1')
    })
    await page.goto('/sklep?cat=13000#catalog', { waitUntil: 'networkidle' })
    await page.evaluate(() => {
      const b = document.querySelector('.cookies-banner') as HTMLElement | null
      if (b) b.style.display = 'none'
      const l = document.querySelector('.ls') as HTMLElement | null
      if (l) l.style.display = 'none'
    })
    const count = page.getByTestId('product-count')
    await count.waitFor()

    // Deep in the grid: toolbar 1 500 px above the viewport top
    const toolbarDocTop = await count.evaluate(el => el.getBoundingClientRect().top + window.scrollY)
    await page.evaluate(y => window.scrollTo(0, y), toolbarDocTop + 1500)
    await page.waitForTimeout(1000)
    const before = await page.evaluate(() => {
      ;(window as unknown as { __ha244: number }).__ha244 = 1
      return { y: Math.round(window.scrollY), nav: performance.getEntriesByType('navigation')[0]?.name }
    })

    await page.screenshot({ path: '.playwright-mcp/ha-2.44/filter-click-before-1440.png' })
    await page.locator('aside').getByText('Tylko dostępne', { exact: true }).click()
    await page.waitForURL(u => u.searchParams.get('stock') === '1', { timeout: 20_000 })
    await page.waitForTimeout(2000) // the smooth scroll to the toolbar

    const after = await page.evaluate(() => ({
      url: location.pathname + location.search,
      y: Math.round(window.scrollY),
      marker: (window as unknown as { __ha244?: number }).__ha244 === 1,
      nav: performance.getEntriesByType('navigation')[0]?.name,
      toolbarTop: Math.round(document.querySelector('[data-testid="product-count"]')!.getBoundingClientRect().top),
    }))
    await page.screenshot({ path: '.playwright-mcp/ha-2.44/filter-click-after-1440.png' })
    console.log(`[filter-click] before scrollY=${before.y} nav=${before.nav}`)
    console.log(`[filter-click] after  url=${after.url} scrollY=${after.y} marker=${after.marker} nav=${after.nav} toolbarTop=${after.toolbarTop}`)

    expect(after.url).toBe('/sklep?cat=13000&stock=1')
    expect(after.marker, 'no full document navigation (window marker survives)').toBe(true)
    expect(after.nav, 'navigation entry unchanged').toBe(before.nav)
    expect(after.toolbarTop).toBeGreaterThanOrEqual(0)
    expect(after.toolbarTop).toBeLessThanOrEqual(200)
  })

  test('Back from a product page restores the URL and the scroll position (1440×900)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      try {
        localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true }))
      } catch {}
      document.documentElement.setAttribute('data-cookies-ok', '1')
    })
    const url = '/sklep?cat=13000&stock=1&sort=price_desc&marka=Seed+Bulk+A&page=2'
    await page.goto(url, { waitUntil: 'networkidle' })
    const cards = page.getByTestId('product-area').getByTestId('product-card')
    await expect(cards).toHaveCount(24)
    const fifteenth = cards.nth(14)
    await fifteenth.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(1500)
    const listUrl = page.url()
    const before = await page.evaluate(() => Math.round(window.scrollY))
    const link = fifteenth.locator('a[href^="/sklep/"]').first()
    const href = await link.getAttribute('href')
    await link.click()
    await page.waitForURL(u => u.pathname === href, { timeout: 20_000 })
    await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20_000 })
    await page.waitForTimeout(1000)
    await page.goBack()
    await page.waitForURL(listUrl, { timeout: 20_000 })
    await page.waitForTimeout(1500)
    const after = await page.evaluate(() => Math.round(window.scrollY))
    console.log(`[back-nav prod 1440] url before=${listUrl} after=${page.url()} scrollY before=${before} after=${after} diff=${Math.abs(after - before)}`)
    expect(page.url()).toBe(listUrl)
    expect(Math.abs(after - before)).toBeLessThanOrEqual(100)
    await expect(fifteenth).toBeInViewport()
    await expect(fifteenth).toHaveCSS('opacity', '1')
  })

  test('the dev-only section fixture switch is absent: header ignored, nothing compiled', async ({ request }) => {
    const res = await request.get('/sklep', { headers: { 'x-ha-shop-fixture': 'hero-slider' } })
    expect(res.status()).toBe(200)
    const html = await res.text()
    expect(html).not.toContain('data-testid="hero-slider"')
    expect(html).not.toContain('ha244hero')

    // No compiled file mentions the fixture (image refs, module) or the switch itself (env name,
    // header name) — the whole branch is gone. Source maps are skipped: they embed the original
    // page.tsx source text (sourcesContent), which is not executed code.
    const hits: string[] = []
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (p.endsWith(path.join('.next', 'dev')) || p.endsWith(path.join('.next', 'cache'))) continue
          walk(p)
        } else if (/\.(js|mjs|cjs|json|html|rsc)$/.test(e.name)) {
          const text = fs.readFileSync(p, 'utf8')
          if (['ha244hero', 'ha320', 'shopSectionsFixture', 'SHOP_TEST_FIXTURES', 'x-ha-shop-fixture'].some(m => text.includes(m))) {
            hits.push(path.relative(process.cwd(), p))
          }
        }
      }
    }
    walk(path.join(process.cwd(), '.next'))
    console.log(`[fixture-absent] compiled files in .next mentioning the fixture or its switch: ${hits.length}${hits.length ? ' → ' + hits.join(', ') : ''}`)
    expect(hits).toEqual([])
  })
})
