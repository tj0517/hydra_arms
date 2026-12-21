/**
 * HA-2.44 — phone "Filtry (n) · Sortuj" bar at the top (sticky under the site header once
 * the list is reached, cart back at bottom-6), and browser Back from a product page
 * restoring filters, sort, page and the list's scroll position.
 */
import { test, expect, type Page } from '@playwright/test';
import { dismissCookies, hideBanner } from './fixtures';

// Test-run screenshots go to .playwright-mcp/ (ignored); docs/screenshots/ha-2.44 holds HA-2.44's committed evidence (HA-3.18).
const SHOT_DIR = '.playwright-mcp/ha-2.44';

async function open(page: Page, url: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await dismissCookies(page);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await hideBanner(page);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null);
  await page.getByTestId('product-area').locator('a[href^="/sklep/"]').first().waitFor({ timeout: 20_000 });
}

const cart = (page: Page) => page.getByRole('button', { name: /KOSZYK/ });

test.describe('Phone bar at the top (HA-2.44)', () => {
  test('375×812: "Filtry · Sortuj" sticks under the header in the list, cart at bottom-6, no overlap', async ({ page }) => {
    await open(page, '/sklep?cat=13000&stock=1', 375, 812);
    const bar = page.getByTestId('mobile-filter-bar');
    await expect(bar.getByRole('button', { name: /^Filtry/ })).toContainText('(2)');

    // Reach the list, then scroll deep into the grid
    const barTopInDoc = await bar.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
    for (const extra of [0, 1500, 3000]) {
      await page.evaluate(y => window.scrollTo(0, y), barTopInDoc + extra);
      await page.waitForTimeout(600);
      const navBottom = await page.locator('nav').first().evaluate(el => el.getBoundingClientRect().bottom);
      const b = (await bar.boundingBox())!;
      const c = (await cart(page).boundingBox())!;
      console.log(`[mobile-bar] scrollY=${await page.evaluate(() => Math.round(scrollY))} nav bottom=${navBottom} bar y=${b.y} h=${b.height} w=${b.width} · cart y=${c.y} bottom=${c.y + c.height} (viewport 812)`);
      expect(b.y).toBeGreaterThanOrEqual(navBottom - 2);
      expect(b.y).toBeLessThanOrEqual(navBottom + 2);
      expect(b.width).toBe(375);
      // cart: bottom-6 = 24 px from the bottom edge
      expect(Math.round(812 - (c.y + c.height))).toBe(24);
      // neither covers the other
      expect(c.y).toBeGreaterThan(b.y + b.height);
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOT_DIR}/mobile-bar-375.png` });

    // Bottom sheet and "Pokaż N wyników" (HA-3.15)
    await bar.getByRole('button', { name: /^Filtry/ }).click();
    const sheet = page.getByTestId('mobile-filter-sheet');
    await expect(sheet).toBeVisible();
    // The sheet sits above the site header (the bar's z-index does not cap it)
    const sheetOnTop = await page.evaluate(() => {
      const el = document.elementFromPoint(187, 20);
      return !!el?.closest('[data-testid="mobile-filter-sheet"]');
    });
    expect(sheetOnTop).toBe(true);
    await sheet.getByRole('button', { name: /^Pokaż \d+ wynik/ }).click();
    await expect(sheet).toBeHidden();
  });

  test('1440: the bar is not shown on desktop, cart at bottom-6', async ({ page }) => {
    await open(page, '/sklep', 1440, 900);
    await expect(page.getByTestId('mobile-filter-bar')).toBeHidden();
    const c = (await cart(page).boundingBox())!;
    expect(Math.round(900 - (c.y + c.height))).toBe(24);
  });
});

test.describe('Back from the product page (HA-2.44)', () => {
  for (const vp of [{ w: 1440, h: 900 }, { w: 375, h: 812 }]) {
    test(`${vp.w}: Back restores filters, sort, page and scroll position`, async ({ page }) => {
      test.setTimeout(60_000); // first dev compile of the product page
      // two filters (stock, brand) + sort + page 2 in category 13000
      const url = '/sklep?cat=13000&stock=1&sort=price_desc&marka=Seed+Bulk+A&page=2';
      await open(page, url, vp.w, vp.h);
      const cards = page.getByTestId('product-area').getByTestId('product-card');
      await expect(cards).toHaveCount(24);

      // Scroll so the 15th product is in the middle of the viewport, let the animations settle
      const fifteenth = cards.nth(14);
      await fifteenth.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(1500);
      const listUrl = page.url();
      const before = await page.evaluate(() => window.scrollY);
      const href = await fifteenth.locator('a[href^="/sklep/"]').first().getAttribute('href');

      await fifteenth.locator('a[href^="/sklep/"]').first().click();
      await page.waitForURL(u => u.pathname === href, { timeout: 20_000 });
      await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1000);

      await page.goBack();
      await page.waitForURL(listUrl, { timeout: 20_000 });
      await expect(cards).toHaveCount(24);
      await page.waitForTimeout(1500);
      const after = await page.evaluate(() => window.scrollY);
      console.log(`[back-nav ${vp.w}] url before=${listUrl} after=${page.url()} scrollY before=${before} after=${after} diff=${Math.abs(after - before)}`);
      expect(page.url()).toBe(listUrl);
      expect(Math.abs(after - before)).toBeLessThanOrEqual(100);
      // the 15th card is on screen and visible (not stuck in its fade-in state)
      await expect(fifteenth).toBeInViewport();
      await expect(fifteenth).toHaveCSS('opacity', '1');
    });
  }
});
