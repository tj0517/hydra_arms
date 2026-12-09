/**
 * Variant groups in the shop (HA-3.04, migration 021).
 *
 * Seed rows (supabase/seed.sql, HA-3.04 block — exactly what the shop sync writes for the BL mock
 * fixtures, see src/lib/shop/__tests__/shopSync.test.ts):
 *   315001..315003  group "Kurtka Żbik softshell": S 399 zł stock 0, M 399 zł × 5, L 449 zł × 2
 *                   → one card „od 399 zł”, stock 7, representative M (cheapest available)
 *   315004/315005   BL group "wiatrowka-test-mix" (permit / no permit) dissolved by the sync
 *                   safeguard → variant_group NULL → two ordinary cards
 *   301001          a product without a group — unchanged
 *
 * Part 1 calls shop_listing()/shop_tree() with a service-role client (SQL-level checks of cards,
 * facets, search and pagination). Part 2 drives the UI: card, group page, variant switch, canonical,
 * /sklep/<id> → 307, 404s, cart line, order + BL mock payload. Screenshots → .playwright-mcp/.
 *
 * Run: HYDRA_TEST_PORT=3101 npx playwright test tests/shop/variant-groups.spec.ts
 */
import { test, expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database, ShopListingItem, ShopListingResult } from '../../src/lib/supabase/types'
import { dismissCookies, hideBanner } from './fixtures'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const SYNC_SECRET = process.env.SYNC_SECRET ?? 'local-sync-secret-dev'
const sb = createClient<Database>(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const SHOT_DIR = '.playwright-mcp'
const GROUP = 'Kurtka Żbik softshell'
const GROUP_PATH = `/sklep/grupa/${encodeURIComponent(GROUP)}`
const S = 315001
const M = 315002
const L = 315003
const MIX_A = 315004
const MIX_B = 315005
const PLAIN = 301001
const JACKETS = 1003

type ListingArgs = Database['public']['Functions']['shop_listing']['Args']
const NO_FILTERS: ListingArgs = {
  p_category_ids: null, p_q: null, p_in_stock: false, p_min: null, p_max: null,
  p_brand: null, p_delivery: null, p_specs: {}, p_sort: 'name_asc', p_page: 1,
}

async function listing(args: Partial<ListingArgs> = {}): Promise<ShopListingResult> {
  const { data, error } = await sb.rpc('shop_listing', { ...NO_FILTERS, ...args })
  expect(error).toBeNull()
  return data as ShopListingResult
}

async function allItems(args: Partial<ListingArgs> = {}): Promise<{ total: number; items: ShopListingItem[] }> {
  const first = await listing({ ...args, p_page: 1 })
  const items = [...first.items]
  for (let p = 2; p <= Math.ceil(first.total / first.page_size); p++) items.push(...(await listing({ ...args, p_page: p })).items)
  return { total: first.total, items }
}

async function activeCount(): Promise<number> {
  const { count, error } = await sb.from('shop_products').select('id', { count: 'exact', head: true }).eq('is_active', true)
  expect(error).toBeNull()
  return count ?? 0
}

// ── Part 1: SQL (shop_listing / shop_tree) ──────────────────────────────────

test.describe('shop_listing — one card per variant group (SQL)', () => {
  test('group of 3 → one card „od 399”, stock 7, 3 variants, representative M; ungrouped product unchanged', async () => {
    const { items } = await allItems()
    const groupCards = items.filter(i => i.variant_group === GROUP)
    expect(groupCards).toHaveLength(1)
    const card = groupCards[0]
    expect(card.id).toBe(M) // cheapest available — S is as cheap but sold out
    expect(Number(card.price_from)).toBe(399)
    expect(Number(card.price_to)).toBe(449)
    expect(card.stock_total).toBe(7)
    expect(card.variant_count).toBe(3)
    expect(card.stock).toBe(5) // the representative's own stock
    expect(items.some(i => i.id === S || i.id === L)).toBe(false)

    const plain = items.find(i => i.id === PLAIN)!
    expect(plain.variant_group).toBeNull()
    expect(Number(plain.price_from)).toBe(Number(plain.price))
    expect(Number(plain.price_to)).toBe(Number(plain.price))
    expect(plain.stock_total).toBe(plain.stock)
    expect(plain.variant_count).toBe(1)
  })

  test('mixed group dissolved by the sync → two separate cards', async () => {
    const { items } = await allItems({ p_q: 'Wiatrówka testowa' })
    expect(items.map(i => i.id).sort()).toEqual([MIX_A, MIX_B])
    expect(items.every(i => i.variant_group === null && i.variant_count === 1)).toBe(true)
    expect(items.find(i => i.id === MIX_B)!.requires_license).toBe(true)
    expect(items.find(i => i.id === MIX_A)!.requires_license).toBe(false)
  })

  test('total, pagination and every page count cards: total = active products − (members − 1) per group', async () => {
    const active = await activeCount()
    const { total, items } = await allItems()
    expect(total).toBe(active - 2) // one group of 3 in the seed
    expect(items).toHaveLength(total)
    expect(new Set(items.map(i => i.id)).size).toBe(total) // no card twice across pages
  })

  test('the group card is computed over the filtered members only', async () => {
    const cheap = (await listing({ p_q: 'Żbik', p_max: 420 })).items
    expect(cheap).toHaveLength(1)
    expect(cheap[0]).toMatchObject({ id: M, variant_count: 2, stock_total: 5 })
    expect(Number(cheap[0].price_to)).toBe(399)

    const inStock = (await listing({ p_q: 'Żbik', p_in_stock: true })).items
    expect(inStock).toHaveLength(1)
    expect(inStock[0]).toMatchObject({ id: M, variant_count: 2, stock_total: 7 })

    const dear = (await listing({ p_q: 'Żbik', p_min: 420 })).items
    expect(dear).toHaveLength(1)
    expect(dear[0]).toMatchObject({ id: L, variant_count: 1, stock_total: 2 })
  })

  test('search counts cards: "Żbik" (3 products) → total 1', async () => {
    const r = await listing({ p_q: 'Żbik' })
    expect(r.total).toBe(1)
    expect(r.items).toHaveLength(1)
  })

  test('brand facet counts cards; category tree counts cards', async () => {
    const { count: testProducts } = await sb.from('shop_products').select('id', { count: 'exact', head: true })
      .eq('is_active', true).eq('brand', 'Test')
    const brands = (await listing()).brands
    expect(brands.find(b => b.brand === 'Test')!.count).toBe((testProducts ?? 0) - 2)

    const { count: jacketProducts } = await sb.from('shop_products').select('id', { count: 'exact', head: true })
      .eq('is_active', true).eq('category_id', JACKETS)
    const { data: tree, error } = await sb.rpc('shop_tree')
    expect(error).toBeNull()
    const jackets = (tree as { categories: Array<{ id: number; count: number }> }).categories.find(c => c.id === JACKETS)!
    expect(jackets.count).toBe((jacketProducts ?? 0) - 2)
    expect((await listing({ p_category_ids: [JACKETS] })).total).toBe(jackets.count)
  })
})

// ── Part 2: UI ──────────────────────────────────────────────────────────────

async function hideDevOverlay(page: Page) {
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null)
}

async function open(page: Page, url: string) {
  await page.setViewportSize({ width: 1280, height: 1100 })
  await dismissCookies(page)
  await page.addInitScript(() => localStorage.removeItem('hydra-cart'))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await hideBanner(page)
  await hideDevOverlay(page)
}

/** Element into view, let the scroll-triggered animations settle, viewport screenshot. */
async function shot(page: Page, selector: ReturnType<Page['locator']>, name: string) {
  await selector.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png` })
}

test.describe('listing card of a group (UI)', () => {
  test('one card „od 399,00”, „3 warianty”, links to the group page, no quick add; product count = cards', async ({ page }) => {
    await open(page, `/sklep?q=${encodeURIComponent('Żbik')}`)
    const cards = page.getByTestId('product-card')
    await expect(cards).toHaveCount(1, { timeout: 20_000 })
    const card = cards.first()
    await expect(card).toHaveAttribute('data-variant-group', GROUP)
    await expect(card.getByTestId('price-from')).toHaveText('od')
    await expect(card.getByTestId('card-price')).toHaveText('399,00')
    await expect(card.getByTestId('variant-count')).toHaveText('3 warianty')
    await expect(card.getByTestId('availability')).not.toContainText('Niedostępny')
    await expect(card.getByRole('heading')).toHaveText('Kurtka softshell Żbik')
    await expect(card.getByTestId('choose-variant')).toHaveAttribute('href', GROUP_PATH)
    await expect(card.getByRole('button', { name: /Do koszyka/ })).toHaveCount(0)
    await expect(page.getByTestId('product-count')).toHaveText(/^1 produkt$/)
    await shot(page, card, 'ha-3.04-card-od-cena')
  })

  test('mixed permit group → two separate cards, permit tag only on 5,5 mm', async ({ page }) => {
    await open(page, `/sklep?q=${encodeURIComponent('Wiatrówka testowa')}`)
    const cards = page.getByTestId('product-card')
    await expect(cards).toHaveCount(2, { timeout: 20_000 })
    const b = page.locator(`[data-testid="product-card"][data-product-id="${MIX_B}"]`)
    const a = page.locator(`[data-testid="product-card"][data-product-id="${MIX_A}"]`)
    await expect(b).toContainText('Wymaga pozwolenia')
    await expect(a).not.toContainText('Wymaga pozwolenia')
    await expect(a.getByTestId('price-from')).toHaveCount(0)
    await expect(page.getByTestId('product-count')).toHaveText(/^2 produkty$/)
    await shot(page, cards.first(), 'ha-3.04-grupa-mieszana-osobne-karty')
  })

  test('card → group page', async ({ page }) => {
    await open(page, `/sklep?q=${encodeURIComponent('Żbik')}`)
    await page.getByTestId('choose-variant').first().click()
    await expect(page).toHaveURL(new RegExp(`${GROUP_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
    await expect(page.getByTestId('variant-picker')).toBeVisible({ timeout: 20_000 })
  })
})

test.describe('group page (UI)', () => {
  test('variant switch changes ?wariant, price, image and stock; canonical without ?wariant', async ({ page }) => {
    await open(page, `${GROUP_PATH}?wariant=${L}`)
    const picker = page.getByTestId('variant-picker')
    await expect(picker).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('pdp-price')).toHaveText('449,00')
    await expect(page.getByTestId('pdp-stock')).toContainText('2 SZT')
    await expect(page.getByTestId('pdp-main-image')).toHaveAttribute('src', /variant-coyote/)
    await expect(page.getByTestId('pdp-sku')).toContainText('5901234567303')
    await expect(picker.locator(`[data-variant-id="${L}"]`)).toHaveAttribute('aria-current', 'true')

    // Every canonical link on the page (Next can briefly hold two while it swaps metadata after a
    // client-side navigation) points at the group page, never with ?wariant.
    const canonicals = () => page.locator('link[rel="canonical"]').evaluateAll(ls => ls.map(l => l.getAttribute('href') ?? ''))
    const canonicalOk = async () => {
      const hrefs = await canonicals()
      return hrefs.length > 0 && hrefs.every(h => h.endsWith(GROUP_PATH) && !h.includes('wariant'))
    }
    await expect.poll(canonicalOk).toBe(true)

    await picker.locator(`[data-variant-id="${M}"]`).click()
    await expect(page).toHaveURL(new RegExp(`\\?wariant=${M}$`))
    await expect(page.getByTestId('pdp-price')).toHaveText('399,00')
    await expect(page.getByTestId('pdp-stock')).toContainText('5 SZT')
    await expect(page.getByTestId('pdp-main-image')).toHaveAttribute('src', /variant-olive/)
    await expect(page.getByTestId('pdp-sku')).toContainText('5901234567302')
    await expect.poll(canonicalOk).toBe(true)
  })

  test('a variant without stock is greyed out and cannot be added to the cart', async ({ page }) => {
    await open(page, `${GROUP_PATH}?wariant=${S}`)
    const picker = page.getByTestId('variant-picker')
    await expect(picker).toBeVisible({ timeout: 20_000 })
    await expect(picker.locator(`[data-variant-id="${S}"]`)).toHaveAttribute('data-available', 'false')
    await expect(picker.locator(`[data-variant-id="${M}"]`)).toHaveAttribute('data-available', 'true')
    await expect(page.getByTestId('pdp-stock')).toContainText('NIEDOSTĘPNY')
    await expect(page.getByTestId('pdp-add')).toBeDisabled()
    await expect(picker.locator(`[data-variant-id="${S}"]`)).toHaveCSS('text-decoration-line', 'line-through')
    await shot(page, picker, 'ha-3.04-wariant-niedostepny-wybrany')

    // M selected: S stays in the picker, greyed and struck through
    await picker.locator(`[data-variant-id="${M}"]`).click()
    await expect(page).toHaveURL(new RegExp(`\\?wariant=${M}$`))
    await expect(page.getByTestId('pdp-add')).toBeEnabled()
    await expect(picker.locator(`[data-variant-id="${S}"]`)).toHaveCSS('text-decoration-line', 'line-through')
    await expect(picker.locator(`[data-variant-id="${M}"]`)).not.toHaveCSS('text-decoration-line', 'line-through')
    await shot(page, picker, 'ha-3.04-picker-wyszarzony-wariant')
  })

  test('/sklep/<id> of a grouped product → 307 to the group page with that variant', async ({ request, page }) => {
    const res = await request.get(`/sklep/${L}`, { maxRedirects: 0 })
    expect(res.status()).toBe(307)
    expect(res.headers()['location']).toBe(`${GROUP_PATH}?wariant=${L}`)

    await open(page, `/sklep/${S}`)
    await expect(page).toHaveURL(new RegExp(`\\?wariant=${S}$`))
    await expect(page.getByTestId('pdp-price')).toHaveText('399,00', { timeout: 20_000 })
  })

  test('/sklep/<id> of an ungrouped product still renders its own page', async ({ request }) => {
    const res = await request.get(`/sklep/${PLAIN}`, { maxRedirects: 0 })
    expect(res.status()).toBe(200)
  })

  test('?wariant from another group, unknown or malformed → default variant (M), never another product, never 500', async ({ request, page }) => {
    for (const q of [`${MIX_B}`, '999999999', 'abc', '-1', '1e3', `${M}x`]) {
      const res = await request.get(`${GROUP_PATH}?wariant=${encodeURIComponent(q)}`)
      expect(res.status(), q).toBe(200)
    }
    await open(page, `${GROUP_PATH}?wariant=${MIX_B}`)
    await expect(page.getByTestId('pdp-price')).toHaveText('399,00', { timeout: 20_000 })
    await expect(page.getByTestId('variant-picker').locator(`[data-variant-id="${M}"]`)).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('h1')).not.toContainText('Wiatrówka')
  })

  test('unknown, dissolved or odd group key → 404; malformed escape → 400 from Next; never 500', async ({ request }) => {
    for (const path of [
      `/sklep/grupa/${encodeURIComponent('nie-ma-takiej-grupy')}`,
      `/sklep/grupa/${encodeURIComponent('wiatrowka-test-mix')}`, // dissolved by the sync safeguard
      `/sklep/grupa/${encodeURIComponent('a/b %zł')}`,             // slash and '%' inside the key
      `/sklep/grupa/${encodeURIComponent(' ')}`,                   // blank after trim
      `/sklep/grupa/${'x'.repeat(201)}`,                           // over the key length limit
    ]) {
      const res = await request.get(path)
      expect(res.status(), path).toBe(404)
    }
    // A broken percent-escape never reaches the page: Next's router answers 400 itself.
    expect((await request.get('/sklep/grupa/%E0%A4%A')).status()).toBe(400)
  })
})

test.describe('cart and order carry the selected variant', () => {
  test.describe.configure({ mode: 'serial' })

  test('cart line = the selected variant, name with its label', async ({ page }) => {
    await open(page, `${GROUP_PATH}?wariant=${L}`)
    await expect(page.getByTestId('pdp-price')).toHaveText('449,00', { timeout: 20_000 })
    await page.getByTestId('pdp-add').click()
    const line = page.getByTestId('cart-line-name').first()
    await expect(line).toHaveText('Kurtka softshell Żbik — L', { timeout: 10_000 })
    const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('hydra-cart') ?? '[]'))
    const ids = (Array.isArray(cart) ? cart : cart.items ?? []).map((e: { product: { id: number } }) => e.product.id)
    expect(ids).toEqual([L])
    await shot(page, line, 'ha-3.04-koszyk-wariant')
  })

  test('order_items and the BL mock payload carry the variant’s product_id', async ({ request }) => {
    const body = {
      items: [{ product_id: L, quantity: 1 }],
      terms_accepted: true,
      shipping: { firstName: 'Test', lastName: 'User', email: 'test@example.com', phone: '123456789', street: 'Testowa 1', city: 'Kraków', zip: '30-001' },
      idempotency_key: crypto.randomUUID(),
      fulfillment_route: 'own',
      shipping_method: 'dhl',
    }
    const res = await request.post('/api/shop/checkout', { data: body, headers: { 'x-forwarded-for': '10.0.34.4' } })
    expect(res.status()).toBe(200)
    const { order_id: orderId } = await res.json()

    const { data: lines, error } = await sb.from('order_items').select('product_id, product_snapshot').eq('order_id', orderId)
    expect(error).toBeNull()
    expect(lines?.map(l => l.product_id)).toEqual([L])
    expect((lines?.[0].product_snapshot as { name?: string }).name).toBe('Kurtka softshell Żbik — L')

    const { data: paid, error: payErr } = await sb.rpc('mark_order_paid', { p_order_id: orderId })
    expect(payErr).toBeNull()
    expect(paid).toBe(true)
    const sync = await request.post('/api/shop/orders/sync', { headers: { 'x-sync-secret': SYNC_SECRET } })
    expect(sync.status()).toBe(200)

    const { data: pushed } = await sb.from('orders').select('baselinker_order_id').eq('id', orderId).single()
    expect(pushed?.baselinker_order_id).not.toBeNull()
    // orders/sync records the addOrder payload in the BL mock (the call counter belongs to markOrderPaid)
    const bl = await (await request.get(`/api/shop/dev/bl-mock-counter?orderId=${orderId}`)).json()
    expect(bl.products).toEqual([{ product_id: String(L), name: 'Kurtka softshell Żbik — L', sku: 'TS-VAR-L', quantity: 1 }])
  })
})
