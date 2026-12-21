/**
 * HA-2.44 — product suggestions: GET /api/shop/suggest and the two search fields
 * (header: whole catalogue; above the list: current category + filters, decision tj
 * 2026-12-01 — typing only suggests, Enter / "Zobacz wszystkie wyniki" applies q).
 */
import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { dismissCookies, hideBanner } from './fixtures';

// Test-run screenshots go to .playwright-mcp/ (ignored); docs/screenshots/ha-2.44 holds HA-2.44's committed evidence (HA-3.18).
const SHOT_DIR = '.playwright-mcp/ha-2.44';
const ALLOWED_KEYS = ['id', 'name', 'price', 'slug', 'thumbnail'];

interface Suggestion { id: number; slug: string | null; name: string; price: number | null; thumbnail: string | null }
interface SuggestBody { total: number; items: Suggestion[] }

async function open(page: Page, url: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await dismissCookies(page);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await hideBanner(page);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null);
  await page.getByTestId('product-area').waitFor({ timeout: 20_000 });
}

const list = (page: Page) => page.getByTestId('search-suggestions');
const items = (page: Page) => list(page).getByTestId('suggestion-item');

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

test.describe('GET /api/shop/suggest (HA-2.44)', () => {
  test('returns only whitelisted public fields, at most 6 items', async ({ request }) => {
    const res = await request.get('/api/shop/suggest?q=seed');
    expect(res.status()).toBe(200);
    const body = (await res.json()) as SuggestBody;
    expect(Object.keys(body).sort()).toEqual(['items', 'total']);
    expect(body.total).toBeGreaterThan(6);
    expect(body.items).toHaveLength(6);
    for (const item of body.items) {
      expect(item).not.toHaveProperty('price_purchase');
      expect(item).not.toHaveProperty('notes_internal');
      expect(Object.keys(item).sort()).toEqual(ALLOWED_KEYS);
    }
  });

  test('validates q and ignores unknown parameters', async ({ request }) => {
    expect((await request.get('/api/shop/suggest?q=a')).status()).toBe(400);
    expect((await request.get('/api/shop/suggest?q=%20a%20')).status()).toBe(400);
    expect((await request.get('/api/shop/suggest')).status()).toBe(400);
    expect((await request.get(`/api/shop/suggest?q=${'x'.repeat(101)}`)).status()).toBe(400);
    // Unknown keys and an invalid cat are dropped by the listing validation, not passed on
    const res = await request.get('/api/shop/suggest?q=seed&foo=1&cat=abc&page=99&select=*');
    expect(res.status()).toBe(200);
    expect(((await res.json()) as SuggestBody).items).toHaveLength(6);
  });

  test('scoped by cat (with subcategories) and stock', async ({ request }) => {
    const all = (await (await request.get('/api/shop/suggest?q=la')).json()) as SuggestBody;
    const scoped = (await (await request.get('/api/shop/suggest?q=la&cat=4001&stock=1')).json()) as SuggestBody;
    const { data } = await admin()
      .from('shop_products')
      .select('id, category_id, stock')
      .in('id', [...all.items, ...scoped.items].map(i => i.id));
    const row = new Map((data ?? []).map(r => [r.id, r]));
    // Unscoped "la" reaches outside 4001 — so scoping is doing something
    expect(all.items.some(i => ![4001, 4002, 4003].includes(row.get(i.id)!.category_id))).toBe(true);
    expect(scoped.items.length).toBeGreaterThan(0);
    for (const i of scoped.items) {
      expect([4001, 4002, 4003]).toContain(row.get(i.id)!.category_id);
      expect(row.get(i.id)!.stock).toBeGreaterThan(0);
    }
    console.log(`[suggest] q=la: all ${all.total}, cat=4001&stock=1 ${scoped.total} → ${scoped.items.map(i => i.name).join('; ')}`);
  });
});

test.describe('Header search suggestions (HA-2.44)', () => {
  test('1440: 4–6 products with thumbnail, name, price; keyboard; "Zobacz wszystkie wyniki"', async ({ page }) => {
    await open(page, '/sklep', 1440, 900);
    const field = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' });
    await field.fill('ta');
    await expect(items(page).first()).toBeVisible();
    const n = await items(page).count();
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(6);
    for (let i = 0; i < n; i++) {
      await expect(items(page).nth(i).getByTestId('suggestion-thumb')).toBeVisible();
      await expect(items(page).nth(i).getByTestId('suggestion-name')).not.toBeEmpty();
      await expect(items(page).nth(i).getByTestId('suggestion-price')).toHaveText(/\d+,\d{2} PLN/); // HA-3.16: one way of writing the currency
    }
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOT_DIR}/suggest-1440.png` });

    // ↓ ↓ highlights the second product, Esc closes, ↓ reopens
    await field.press('ArrowDown');
    await field.press('ArrowDown');
    await expect(items(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await field.press('Escape');
    await expect(list(page)).toHaveCount(0);
    await field.press('ArrowDown');
    await expect(items(page).first()).toBeVisible();

    // "Zobacz wszystkie wyniki" → /sklep?q=ta
    await list(page).getByTestId('suggestions-see-all').click();
    await page.waitForURL(u => u.pathname === '/sklep' && u.searchParams.get('q') === 'ta', { timeout: 20_000 });
  });

  test('Enter on a highlighted product opens it', async ({ page }) => {
    await open(page, '/sklep', 1440, 900);
    const field = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' });
    await field.fill('ta');
    await expect(items(page).nth(1)).toBeVisible();
    const href = await items(page).nth(1).getAttribute('href');
    await field.press('ArrowDown');
    await field.press('ArrowDown');
    await field.press('Enter');
    await page.waitForURL(u => u.pathname === href, { timeout: 20_000 });
  });

  test('no results state', async ({ page }) => {
    await open(page, '/sklep', 1440, 900);
    const field = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' });
    await field.fill('qqzzxxw');
    await expect(list(page).getByTestId('suggestions-empty')).toHaveText('Brak wyników dla „qqzzxxw”');
    await expect(items(page)).toHaveCount(0);
    await page.screenshot({ path: `${SHOT_DIR}/suggest-1440-no-results.png` });
  });

  test('375: mobile header field suggests', async ({ page }) => {
    await open(page, '/sklep', 375, 812);
    await page.getByRole('button', { name: 'Szukaj', exact: true }).click();
    const field = page.getByTestId('header-search-mobile').getByRole('combobox', { name: 'Szukaj w sklepie' });
    await field.fill('ol');
    await expect(items(page).first()).toBeVisible();
    expect(await items(page).count()).toBeGreaterThanOrEqual(4);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOT_DIR}/suggest-375.png` });
  });
});

test.describe('Search above the list (HA-2.44)', () => {
  test('?cat=4001&stock=1: suggests only in-stock products from 4001 and subcategories; Enter keeps the filters', async ({ page }) => {
    await open(page, '/sklep?cat=4001&stock=1', 1440, 900);
    // Toolbar just under the fixed header (the toolbar wrapper has scroll-mt-24)
    await page.getByTestId('product-count').evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 140));
    await page.waitForTimeout(1500);
    const before = page.url();
    const field = page.getByRole('combobox', { name: 'Szukaj produktu' });
    await field.fill('la');
    await expect(items(page).first()).toBeVisible();
    // Typing does not change the listing
    await page.waitForTimeout(700);
    expect(page.url()).toBe(before);

    const ids = (await items(page).evaluateAll(els => els.map(e => Number(e.getAttribute('href')!.split('/').pop()))));
    const { data } = await admin().from('shop_products').select('id, category_id, stock').in('id', ids);
    expect(data).toHaveLength(ids.length);
    for (const r of data!) {
      expect([4001, 4002, 4003]).toContain(r.category_id);
      expect(r.stock).toBeGreaterThan(0);
    }
    console.log(`[suggest] field above list, cat=4001&stock=1 "la": ids ${ids.join(', ')}`);
    await page.screenshot({ path: `${SHOT_DIR}/suggest-listing-scoped-1440.png` });

    await field.press('Enter');
    await page.waitForURL(u => u.searchParams.get('q') === 'la', { timeout: 20_000 });
    const url = new URL(page.url());
    expect(url.searchParams.get('cat')).toBe('4001');
    expect(url.searchParams.get('stock')).toBe('1');
    await expect(page.getByTestId('product-count')).toHaveText(`${ids.length} ${ids.length === 1 ? 'produkt' : 'produkty'}`);
  });
});
