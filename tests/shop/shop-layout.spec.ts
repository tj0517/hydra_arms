/**
 * Shop look (HA-3.11): loading screen on company pages only, one-line shop header at every
 * width, checkout inside the frame lines with room for the fixed elements.
 *
 * These tests must NOT use dismissCookies(): it fakes innerWidth = 480, which makes the loading
 * screen skip itself and would hide the very thing tested here.
 */
import { test, expect, type Page, type BrowserContext, type APIRequestContext } from '@playwright/test';

/** Cookie consent + a probe that remembers whether the loading screen was ever painted. */
async function prepare(context: BrowserContext) {
  await context.addInitScript(() => {
    localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    const w = window as unknown as { __lsSeen: boolean };
    w.__lsSeen = false;
    const probe = () => {
      const ls = document.querySelector('.ls');
      if (ls && getComputedStyle(ls).display !== 'none') w.__lsSeen = true;
      requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
  });
}

const loadingSeen = (page: Page) => page.evaluate(() => (window as unknown as { __lsSeen: boolean }).__lsSeen);

type ApiProduct = { id: number; price: number; product_type: string };

async function standardProduct(request: APIRequestContext): Promise<ApiProduct> {
  let found: ApiProduct | undefined;
  await expect(async () => {
    const json = await (await request.get('/api/shop/products?in_stock=true')).json();
    found = (json.products as ApiProduct[]).find(p => p.product_type === 'standard');
    expect(found).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  return found!;
}

async function openCheckout(page: Page, request: APIRequestContext, width: number) {
  const product = await standardProduct(request);
  await page.addInitScript(cart => localStorage.setItem('hydra-cart', JSON.stringify(cart)), [{ product, quantity: 2 }]);
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/sklep/zamowienie', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('place-order').waitFor({ timeout: 30_000 });
}

test.beforeEach(async ({ context }) => { await prepare(context); });

test.describe('loading screen', () => {
  const ORDER_PAGE = '/sklep/zamowienie/00000000-0000-4000-8000-000000000000';

  test('server HTML: absent on shop and account pages, present on company pages', async ({ request }) => {
    const { id } = await standardProduct(request);
    for (const path of ['/sklep', `/sklep/${id}`, '/sklep/zamowienie', ORDER_PAGE, '/konto/login', '/konto/rejestracja']) {
      expect(await (await request.get(path)).text(), path).not.toMatch(/class="ls[ "]/);
    }
    for (const path of ['/', '/uslugi']) {
      expect(await (await request.get(path)).text(), path).toMatch(/class="ls[ "]/);
    }
  });

  test('browser: never painted in the shop, painted on / and /uslugi and then gone', async ({ page, request }) => {
    test.setTimeout(120_000);
    const { id } = await standardProduct(request);
    for (const path of ['/sklep', `/sklep/${id}`, '/sklep/zamowienie', ORDER_PAGE, '/konto/login']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);
      expect(await loadingSeen(page), path).toBe(false);
    }
    for (const path of ['/', '/uslugi']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => loadingSeen(page), { message: path }).toBe(true);
      await expect(page.locator('.ls')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('html')).not.toHaveClass(/loading-active/);
    }
  });

  test('entering through /sklep, then /uslugi → no loading screen and the title types itself', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    await page.locator('nav').getByRole('link', { name: 'Usługi' }).click();
    await page.waitForURL('**/uslugi', { timeout: 30_000 });
    await expect(page.locator('main h1, h1').first()).not.toHaveText(/^\s*$/, { timeout: 15_000 });
    expect(await loadingSeen(page)).toBe(false);
  });

  test('terms opened from checkout in a new tab → no loading screen', async ({ page, request, context }) => {
    await openCheckout(page, request, 1440);
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('terms-acceptance').getByRole('link', { name: /Regulamin/ }).click(),
    ]);
    await tab.waitForLoadState('domcontentloaded');
    await tab.waitForTimeout(500);
    expect(new URL(tab.url()).pathname).toBe('/regulamin');
    expect(await loadingSeen(tab)).toBe(false);
  });
});

test.describe('shop header', () => {
  const header = (page: Page) => page.evaluate(() => {
    const row = document.querySelector('nav > div')!;
    const logo = row.querySelector('img')!;
    const items = [...row.querySelectorAll(':scope > ul > li')].filter(li => li.getClientRects().length > 0);
    return {
      row: row.getBoundingClientRect().height,
      logo: { w: logo.getBoundingClientRect().width, h: logo.getBoundingClientRect().height },
      items: items.map(li => ({ text: li.textContent, h: li.getBoundingClientRect().height, right: li.getBoundingClientRect().right })),
      rowRight: row.getBoundingClientRect().right,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  test('one line at every width, logo never squeezed', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 800 });
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('nav ul li').first()).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await header(page)).logo.w).toBeGreaterThan(40);
    const full = await header(page);

    for (const width of [1024, 1068, 1239, 1240, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      const h = await header(page);
      expect(h.row, `row height at ${width}`).toBe(full.row);
      expect(h.logo.w, `logo width at ${width}`).toBeCloseTo(full.logo.w, 0);
      for (const item of h.items) {
        expect(item.h, `"${item.text}" at ${width}`).toBeLessThanOrEqual(26); // one 24 px line
        expect(item.right, `"${item.text}" inside the bar at ${width}`).toBeLessThanOrEqual(h.rowRight);
      }
      expect(h.items.length > 0, `links shown at ${width}`).toBe(width >= 1240);
      expect(h.overflow, `horizontal scroll at ${width}`).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('header-search')).toBeVisible({ visible: width >= 1240 });
      await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible({ visible: width < 1240 });
    }
  });

  test('just below the switch: icon menu and search open and work', async ({ page }) => {
    await page.setViewportSize({ width: 1239, height: 800 });
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    const burger = page.getByRole('button', { name: 'Menu' });
    const panel = page.locator('div.fixed.inset-0.shopnav\\:hidden');
    await expect(async () => {
      await burger.click();
      await expect(panel).toHaveCSS('opacity', '1', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    for (const name of ['Usługi', '[ Sklep ]', '[ Zaloguj ]', '[ Zarejestruj ]']) {
      await expect(panel.getByRole('link', { name })).toBeVisible();
    }
    await burger.click();
    await expect(panel).toHaveCSS('opacity', '0');

    await page.getByRole('button', { name: 'Szukaj', exact: true }).click();
    const field = page.getByTestId('header-search-mobile').getByRole('combobox', { name: 'Szukaj w sklepie' });
    await expect(field).toBeFocused();
    await field.fill('test');
    await field.press('Enter');
    await page.waitForURL(/\/sklep\?q=test/);

    await expect(async () => {
      await burger.click();
      await expect(panel).toHaveCSS('opacity', '1', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await panel.getByRole('link', { name: '[ Zaloguj ]' }).click();
    await page.waitForURL('**/konto/login');
  });
});

test.describe('checkout layout', () => {
  for (const width of [390, 1024, 1068, 1280]) {
    test(`${width} px: inside the frame lines, no horizontal scroll, everything can be scrolled clear`, async ({ page, request }) => {
      await openCheckout(page, request, width);
      const layout = await page.evaluate(() => {
        const lines = document.querySelector('.lines-grid')!.getBoundingClientRect();
        const outside = [...document.querySelectorAll('main *')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.left < lines.left || r.right > lines.right);
        });
        return {
          outside: outside.map(el => `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 40)}`),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(layout.outside).toEqual([]);
      expect(layout.overflow).toBeLessThanOrEqual(0);

      // The test-mode banner is off on this server: stand in for it (same box as TestModeBanner).
      await page.evaluate(() => {
        if (document.querySelector('[data-testid="test-mode-banner"]')) return;
        document.body.insertAdjacentHTML('beforeend',
          `<div data-testid="test-mode-banner" style="position:fixed;left:0;right:0;bottom:0;padding:0 16px 8px;pointer-events:none">
             <p style="padding:6px 16px;font-size:11px;letter-spacing:.18em;text-align:center">TRYB TESTOWY — PŁATNOŚCI NIE SĄ PRAWDZIWE</p></div>`);
      });
      // Every piece of text, field and button must have a scroll position where nothing fixed covers it.
      const neverClear = await page.evaluate(async () => {
        const cart = [...document.querySelectorAll('button')].find(b => /KOSZYK/.test(b.textContent ?? '') && getComputedStyle(b).position === 'fixed')!;
        const banner = document.querySelector('[data-testid="test-mode-banner"]')!;
        const nav = document.querySelector('nav')!;
        const left = new Set([...document.querySelectorAll('main *, footer *')].filter(el =>
          el.getClientRects().length > 0 && !el.closest('svg') &&
          (el.matches('button, input') || (el.children.length === 0 && (el.textContent ?? '').trim() !== ''))));
        const max = document.documentElement.scrollHeight;
        for (let y = 0; y <= max; y += 50) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await new Promise(requestAnimationFrame);
          const fixed = [cart, banner].map(f => f.getBoundingClientRect());
          const top = nav.getBoundingClientRect().bottom;
          for (const el of left) {
            const r = el.getBoundingClientRect();
            const inView = r.top >= top && r.bottom <= window.innerHeight;
            const covered = fixed.some(f => r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top);
            if (inView && !covered) left.delete(el);
          }
        }
        return [...left].map(el => `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 60)}`);
      });
      expect(neverClear).toEqual([]);
    });
  }

  test('line price in the summary ends with PLN', async ({ page, request }) => {
    const { price } = await standardProduct(request);
    await openCheckout(page, request, 1280);
    const amount = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(price * 2);
    const line = page.getByTestId('checkout-line-name').locator('xpath=ancestor::li');
    await expect(line.locator('> p')).toHaveText(`${amount} PLN`);
  });
});
