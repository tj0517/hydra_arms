/**
 * HA-3.15 — shop gaps after the client's remarks (2026-12-21):
 *   1. a Sanity product block shows one card per variant group (fixture block „Nowości”,
 *      header `x-ha-shop-fixture: new-arrivals`, dev server only — Sanity is read-only);
 *   2. the variant picker orders clothing sizes XS…XXL;
 *   3. search matches ANY typed word, more matched words first („Trafność”), a picked sort wins;
 *   4. the product page shows no supplier parameter and no SKU, EAN stays;
 *   5. supplier parameters are never listing filters.
 *
 * Seed: 315001..315003 group „Kurtka Żbik softshell” (S/M/L, highest ids with images);
 * 302002 „Plecak taktyczny 40L Multicam” (both words of „Plecak Multicam”, not adjacent);
 * 304002 carries „SKU Kolba/Sharg/Spechurt” + „Źródło opisu” and EAN 5901234567012,
 * 314001 two more values of them (supabase/seed.sql, HA-3.15 block). Read-only.
 *
 * Run: HYDRA_TEST_PORT=3501 npx playwright test tests/shop/shop-gaps.spec.ts
 */
import { test, expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database, ShopListingResult } from '../../src/lib/supabase/types'
import { dismissCookies, hideBanner } from './fixtures'

const SHOT_DIR = '.playwright-mcp/ha-3.15'
const GROUP = 'Kurtka Żbik softshell'
const GROUP_PATH = `/sklep/grupa/${encodeURIComponent(GROUP)}`
const PLECAK = 302002 // „Plecak taktyczny 40L Multicam”
const LUNETA_10X = 304002 // supplier parameters + EAN
const EAN = '5901234567012'
const SUPPLIER_KEYS = ['SKU Kolba', 'SKU Sharg', 'SKU Spechurt', 'Źródło opisu']

const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321',
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  { auth: { autoRefreshToken: false, persistSession: false } },
)

async function open(page: Page, url: string, width = 1440, height = 900, fixture?: string) {
  await page.setViewportSize({ width, height })
  if (fixture) await page.setExtraHTTPHeaders({ 'x-ha-shop-fixture': fixture })
  await dismissCookies(page)
  await page.addInitScript(() => localStorage.removeItem('hydra-cart'))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await hideBanner(page)
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null)
}

/** Element into view, ~2 s for the scroll-triggered animations, viewport screenshot. */
async function shot(page: Page, el: ReturnType<Page['locator']>, name: string) {
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png` })
}

const cards = (scope: ReturnType<Page['locator']>) => scope.getByTestId('product-card')
const cardIds = async (scope: ReturnType<Page['locator']>) =>
  (await cards(scope).evaluateAll(els => els.map(e => Number(e.getAttribute('data-product-id')))))

async function listing(args: Partial<Database['public']['Functions']['shop_listing']['Args']>) {
  const { data, error } = await admin.rpc('shop_listing', {
    p_category_ids: null, p_q: null, p_in_stock: false, p_min: null, p_max: null,
    p_brand: null, p_delivery: null, p_specs: {}, p_sort: 'name_asc', p_page: 1, ...args,
  })
  expect(error).toBeNull()
  return data as ShopListingResult
}

test.describe('HA-3.15 — Sanity block: one card per variant group', () => {
  test('Nowości shows the group once, linking to the group page; the freed slots go to the next products', async ({ page }) => {
    await open(page, '/sklep', 1440, 900, 'new-arrivals')
    const block = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Nowości' }) }).first()
    await expect(cards(block).first()).toBeVisible({ timeout: 20_000 })
    const groupCards = block.locator(`[data-testid="product-card"][data-variant-group="${GROUP}"]`)
    await expect(groupCards).toHaveCount(1)
    await expect(groupCards.getByRole('link').first()).toHaveAttribute('href', GROUP_PATH)
    await expect(groupCards.getByTestId('price-from')).toHaveText('od')
    // never two sizes side by side: no other card of 315001..315003
    const ids = await cardIds(block)
    expect(ids.filter(id => id >= 315001 && id <= 315003)).toHaveLength(1)
    // the seed has one more product with an image (313003): it takes a freed slot right after
    // the group card (product-blocks.spec may give a few bulk rows an image meanwhile → ≤ 4)
    expect(ids.slice(0, 2)).toEqual([315002, 313003])
    expect(ids.length).toBeLessThanOrEqual(4)
    expect(new Set(ids).size).toBe(ids.length)
    await shot(page, block, 'block-nowosci-1440')
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, groupCards, 'block-nowosci-375')
  })
})

test.describe('HA-3.15 — variant picker', () => {
  test('sizes in clothing order S, M, L (not alphabetical)', async ({ page }) => {
    await open(page, GROUP_PATH)
    const picker = page.getByTestId('variant-picker')
    await expect(picker).toBeVisible({ timeout: 20_000 })
    const labels = await picker.locator('[data-variant-id]').allInnerTexts()
    expect(labels.map(l => l.trim().split(/\s+/)[0])).toEqual(['S', 'M', 'L'])
    await shot(page, picker, 'picker-1440')
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, picker, 'picker-375')
  })
})

test.describe('HA-3.15 — search by words', () => {
  test('RPC: „Plecak Multicam” finds the product whose words are not adjacent; two words rank first', async () => {
    const r = await listing({ p_q: 'Plecak Multicam', p_sort: 'relevance' })
    const ids = r.items.map(i => i.id)
    expect(ids).toContain(PLECAK)
    expect(ids[0]).toBe(PLECAK) // both words
    expect(ids.length).toBeGreaterThan(1) // products with one of the words follow
    // a picked sort wins: price ascending over the same matches
    const byPrice = await listing({ p_q: 'Plecak Multicam', p_sort: 'price_asc' })
    const prices = byPrice.items.map(i => Number(i.price_from ?? i.price))
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
    expect(byPrice.items.map(i => i.id).sort()).toEqual([...ids].sort())
  })

  test('RPC: a query of only LIKE metacharacters does not match everything', async () => {
    for (const q of ['%', '_', '\\', '%_\\', '% _']) {
      expect((await listing({ p_q: q, p_sort: 'relevance' })).total, q).toBe(0)
    }
  })

  test('listing: /sklep?q=Plecak Multicam shows it, „Trafność” is the default sort', async ({ page }) => {
    await open(page, '/sklep?q=Plecak%20Multicam')
    const grid = page.locator('main')
    await expect(grid.locator(`[data-testid="product-card"][data-product-id="${PLECAK}"]`)).toBeVisible({ timeout: 20_000 })
    expect((await cardIds(grid))[0]).toBe(PLECAK)
    const sortBtn = page.getByRole('button', { name: /^Sortowanie:/ })
    await expect(sortBtn).toHaveAccessibleName('Sortowanie: Trafność')
    await shot(page, grid.locator(`[data-testid="product-card"][data-product-id="${PLECAK}"]`), 'search-plecak-multicam-1440')
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, grid.locator(`[data-testid="product-card"][data-product-id="${PLECAK}"]`), 'search-plecak-multicam-375')
  })

  test('listing: no phrase → no „Trafność” option; a picked „Nazwa A–Z” stays in the URL with a phrase', async ({ page }) => {
    await open(page, '/sklep')
    const sortBtn = page.getByRole('button', { name: /^Sortowanie:/ })
    await expect(sortBtn).toHaveAccessibleName('Sortowanie: Nazwa A–Z', { timeout: 20_000 })
    const menu0 = page.locator('[role="listbox"]:visible')
    await expect(async () => {
      if (!(await menu0.isVisible())) await sortBtn.click()
      await expect(menu0).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 20_000 })
    await expect(menu0.getByText('Nazwa Z–A')).toBeVisible()
    await expect(page.getByRole('option', { name: 'Trafność' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    await open(page, '/sklep?q=Plecak%20Multicam')
    await expect(sortBtn).toHaveAccessibleName('Sortowanie: Trafność', { timeout: 20_000 })
    const menu = page.locator('[role="listbox"]:visible')
    // a click before hydration opens nothing — retry until the menu is there
    await expect(async () => {
      if (!(await menu.isVisible())) await sortBtn.click()
      await expect(menu).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 20_000 })
    await expect(menu.getByText('Trafność')).toBeVisible()
    await menu.getByText('Nazwa A–Z').click()
    await expect(page).toHaveURL(/sort=name_asc/)
    await expect(sortBtn).toHaveAccessibleName('Sortowanie: Nazwa A–Z')
  })

  test('suggestions: /api/shop/suggest?q=Plecak Multicam returns it first, public fields only', async ({ request }) => {
    const res = await request.get('/api/shop/suggest?q=Plecak%20Multicam')
    expect(res.status()).toBe(200)
    const body = await res.json()
    expect(body.items.map((i: { id: number }) => i.id)[0]).toBe(PLECAK)
    for (const item of body.items) expect(item).not.toHaveProperty('price_purchase')
  })
})

test.describe('HA-3.15 — no supplier data for customers', () => {
  test('product page: no supplier parameter, no SKU, EAN stays', async ({ page }) => {
    await open(page, `/sklep/${LUNETA_10X}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 })
    const main = page.locator('main')
    await expect(main.getByText('Powiększenie').first()).toBeVisible()
    for (const k of SUPPLIER_KEYS) await expect(main.getByText(k, { exact: false })).toHaveCount(0)
    await expect(main.getByText('Spechurt')).toHaveCount(0)
    await expect(main.getByText(/SKU/)).toHaveCount(0)
    await expect(main.getByText('KD-LO-001')).toHaveCount(0) // the product's SKU, no watermark
    await expect(page.getByTestId('pdp-ean')).toHaveText(`EAN: ${EAN}`)
    await shot(page, main.getByText('Dane techniczne'), 'pdp-specs-1440')
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, main.getByText('Dane techniczne'), 'pdp-specs-375')
  })

  test('RPC: supplier parameters are never offered as filters, nor applied from the URL', async () => {
    const r = await listing({ p_category_ids: [4003] })
    const keys = r.specs.map(s => s.key)
    for (const k of SUPPLIER_KEYS) expect(keys).not.toContain(k)
    expect(keys.sort()).toEqual(['Powiększenie', 'Średnica obiektywu'])
    const filtered = await listing({ p_category_ids: [4003], p_specs: { 'Źródło opisu': ['Spechurt'] } })
    expect(filtered.total).toBe(r.total)
  })
})
