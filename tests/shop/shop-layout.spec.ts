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

/** Dev-only switch in the (main) layout: shows the real test-mode banner. */
const TEST_MODE = { 'x-ha-shop-fixture': 'test-mode-banner' };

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
      await page.setExtraHTTPHeaders(TEST_MODE); // the real banner, so the room is measured with it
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

      // Every piece of text, field and button must have a scroll position where nothing fixed covers it.
      const neverClear = await page.evaluate(async () => {
        const cart = document.querySelector('[data-testid="cart-trigger"]')!;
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

  for (const width of [375, 1280]) {
    test(`${width} px: line prices end where the totals do, also when a long list scrolls`, async ({ page, request }) => {
      const json = await (await request.get('/api/shop/products?in_stock=true')).json();
      const standard = (json.products as ApiProduct[]).filter(p => p.product_type === 'standard');
      // HA-3.17: the cart drops products taken by other orders; this API still reports the raw stock.
      const checked = await (await request.post('/api/shop/cart/validate', { data: { ids: standard.map(p => p.id) } })).json();
      const free = new Set((checked.products as { id: number; stock: number }[]).filter(p => p.stock > 0).map(p => p.id));
      const products = standard.filter(p => free.has(p.id)).slice(0, 10);
      expect(products.length).toBeGreaterThanOrEqual(4);
      await page.setViewportSize({ width, height: 400 });
      await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
      for (const cart of [products.slice(0, 1), products]) {
        await page.evaluate(items => localStorage.setItem('hydra-cart', JSON.stringify(items)), cart.map(product => ({ product, quantity: 1 })));
        await page.goto('/sklep/zamowienie', { waitUntil: 'domcontentloaded' });
        await expect(page.getByTestId('checkout-line-price')).toHaveCount(cart.length, { timeout: 30_000 });
        const total = (await page.getByTestId('summary-total').boundingBox())!;
        for (const price of await page.getByTestId('checkout-line-price').all()) {
          const box = (await price.boundingBox())!;
          expect(Math.abs(box.x + box.width - (total.x + total.width))).toBeLessThan(1);
        }
      }
      const scrolled = await page.getByTestId('summary-scroll').evaluate(el => {
        el.scrollTop = el.scrollHeight;
        return { top: el.scrollTop, hidden: el.scrollHeight - el.clientHeight };
      });
      expect(scrolled.hidden).toBeGreaterThan(0);
      expect(scrolled.top).toBeGreaterThan(0);
    });
  }
});

test.describe('floating cart button and test-mode banner', () => {
  const boxes = async (page: Page) => ({
    cart: (await page.getByTestId('cart-trigger').boundingBox())!,
    banner: (await page.getByTestId('test-mode-banner').locator('p').boundingBox())!,
  });

  test('banner on: both fully visible and apart at every width, button clickable at 375 px', async ({ page }) => {
    await page.setExtraHTTPHeaders(TEST_MODE);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('cart-trigger').waitFor({ timeout: 20_000 });
    for (const width of [320, 375, 390, 600, 768, 1023, 1024, 1068, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const { cart, banner } = await boxes(page);
      const apart = cart.y + cart.height <= banner.y || cart.x >= banner.x + banner.width;
      expect(apart, `no overlap at ${width}: ${JSON.stringify({ cart, banner })}`).toBe(true);
      for (const b of [cart, banner]) {
        expect(b.x, `left at ${width}`).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, `right at ${width}`).toBeLessThanOrEqual(width);
        expect(b.y + b.height, `bottom at ${width}`).toBeLessThanOrEqual(800);
      }
    }
    await page.setViewportSize({ width: 375, height: 800 });
    expect((await boxes(page)).banner.height, 'the banner wraps at 375').toBeGreaterThan(40);
    await expect(async () => {
      await page.getByTestId('cart-trigger').click({ timeout: 2000 });
      await expect(page.getByText('Koszyk jest pusty').first()).toBeInViewport({ timeout: 1500 });
    }).toPass({ timeout: 20_000 });
  });

  // HA-3.16: from 1024 px up the right edge sits on the frame line (32 px), not 8 px past it.
  test('banner off: the button stays 24 px from the corner, 32 px from the right edge from 1024 px up', async ({ page }) => {
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('cart-trigger').waitFor({ timeout: 20_000 });
    for (const width of [375, 1023, 1024, 1068, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(300); // the button's own 200 ms transition
      const box = (await page.getByTestId('cart-trigger').boundingBox())!;
      expect(Math.round(width - box.x - box.width), `right at ${width}`).toBe(width >= 1024 ? 32 : 24);
      expect(Math.round(800 - box.y - box.height), `bottom at ${width}`).toBe(24);
    }
  });
});

test.describe('product page is never wider than the phone', () => {
  // Real phone emulation: a too-wide page then also widens innerWidth and pushes the fixed
  // header icons off-screen, exactly as on a device.
  test.use({ viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true });

  const LONG_NAME = 'Ochrona indywidualna, słuchu, wzroku i balistyka';
  const LONG_WORD = 'Wysokospecjalistycznewyposażenieochronneibalistyczne';

  for (const [name, path] of [
    ['product page', '/sklep/312001'],
    ['variant group page', `/sklep/grupa/${encodeURIComponent('Kurtka Żbik softshell')}`],
  ] as const) {
    test(`${name}: long category names wrap, header icons stay on screen and work`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const links = page.getByTestId('breadcrumbs').getByRole('link');
      await links.nth(1).waitFor({ timeout: 20_000 });
      const burger = page.getByRole('button', { name: 'Menu' });
      const panel = page.locator('div.fixed.inset-0.shopnav\\:hidden');
      const toggle = (opacity: string) => expect(async () => {
        await burger.click({ timeout: 2000 });
        await expect(panel).toHaveCSS('opacity', opacity, { timeout: 1500 });
      }).toPass({ timeout: 20_000 });
      await toggle('1'); // proves hydration is done, so React will not restore the labels below
      await toggle('0');

      // The seed has only short category names: put production-length ones into the real links.
      for (const label of [LONG_NAME, LONG_WORD]) {
        await links.evaluateAll((els, text) => els.slice(1).forEach(el => { el.textContent = text; }), label);
        for (const width of [320, 768, 375]) {
          await page.setViewportSize({ width, height: 800 });
          await expect.poll(
            () => page.evaluate(() => [window.innerWidth, document.documentElement.scrollWidth]),
            { message: `${label} at ${width}` },
          ).toEqual([width, width]);
        }
      }

      const search = page.getByRole('button', { name: 'Szukaj', exact: true });
      for (const icon of [burger, search]) {
        const box = (await icon.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(375);
      }
      await toggle('1');
      await toggle('0');
      await search.click();
      await expect(page.getByTestId('header-search-mobile')).toHaveCSS('opacity', '1');
    });
  }
});
