/**
 * HA-3.16 — shop → cart → checkout without stumbles (audit HA-3.13).
 *
 *   1. header search: after Enter the results are in view and the phrase stays in the field;
 *   2. „Koszyk” opens the cart drawer on every page it is shown on; on checkout a change in the
 *      drawer recalculates the summary at once;
 *   3. checkout errors: the first invalid field is scrolled into view, marked (aria-invalid) and
 *      has its message next to it; „Tworzenie zamówienia…” is in view after the click;
 *   4. whitespace-only fields, too long values and more than 20 units of one product are refused
 *      by the server too (requests sent past the browser); the data typed survives a refresh;
 *   5. the 20-unit limit is visible and enforced already in the cart;
 *   6. the product page says the same about stock as the cart and the checkout;
 *   7. „Więcej z kategorii X” = products of X only; a permit product says „Wymaga pozwolenia”;
 *   8. prices are written with „PLN” everywhere.
 *
 * Seed (supabase/seed.sql), read from the local database — see the SELECTs in docs/tasks/HA-3.16.md:
 *   301001 „Spodnie taktyczne Ripstop Multicam”  source_warehouse 'own',   stock 45, category 1002
 *   302002 „Plecak taktyczny 40L Multicam”       source_warehouse 'sharg', stock 18, category 2003
 *   304001 „Latarka taktyczna SureFire G2X Pro”  the only product of category 4002
 *   315005 „Wiatrówka testowa 5,5 mm”            requires_license, category 2005
 *
 * Local stack only (playwright.config.ts refuses prod). Orders created here are removed again;
 * the logged-in tests use seed account A of HA-3.19 and create no account.
 * Run: HYDRA_TEST_PORT=3401 npx playwright test tests/shop/shop-flow.spec.ts
 */
import { test, expect, type Page, type APIRequestContext, type BrowserContext } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../src/lib/supabase/types'
import { SEED_A, SEED_PASSWORD, signIn } from './account/helpers'

const SHOT_DIR = '.playwright-mcp/ha-3.16'
const OWN = { id: 301001, category: 1002, name: 'Spodnie taktyczne Ripstop Multicam' }
const SUPPLIER = { id: 302002, category: 2003, name: 'Plecak taktyczny 40L Multicam' }
const ALONE = { id: 304001, category: 4002, name: 'Latarka taktyczna SureFire G2X Pro' }
const LICENSE = { id: 315005, category: 2005, name: 'Wiatrówka testowa 5,5 mm' }
const ORDER_PAGE = '/sklep/zamowienie/00000000-0000-4000-8000-000000000000'
const FORM_KEY = 'hydra-checkout-form'

type SeedProduct = { id: number; category: number; name: string }
type ApiProduct = { id: number; name: string; price: number; stock: number; source_warehouse: string | null }

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(SUPABASE_URL)) throw new Error('shop-flow.spec.ts runs on the local stack only')
const admin = createClient<Database>(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { autoRefreshToken: false, persistSession: false },
})

const fmt = (n: number) => new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

let ipCounter = 0
/** A fresh client address per checkout request: the route allows 5 a minute per address. */
const uniqueIp = () => `10.16.${Math.floor(ipCounter / 250) % 250}.${(ipCounter++ % 250) + 1}`

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }))
  })
})

async function apiProduct(request: APIRequestContext, seed: SeedProduct): Promise<ApiProduct> {
  let found: ApiProduct | undefined
  await expect(async () => {
    const json = await (await request.get(`/api/shop/products?category=${seed.category}`)).json()
    found = (json.products as ApiProduct[]).find(p => p.id === seed.id)
    expect(found, `seed product ${seed.id}`).toBeTruthy()
  }).toPass({ timeout: 30_000 })
  return found!
}

/** Puts products into the cart once per tab (a later reload keeps what the test changed). */
async function seedCart(context: BrowserContext, request: APIRequestContext, lines: [SeedProduct, number][]) {
  const cart = []
  for (const [seed, quantity] of lines) cart.push({ product: await apiProduct(request, seed), quantity })
  await context.addInitScript(items => {
    if (sessionStorage.getItem('ha316-seeded')) return
    sessionStorage.setItem('ha316-seeded', '1')
    localStorage.setItem('hydra-cart', JSON.stringify(items))
  }, cart)
  return cart
}

const hideDevOverlay = (page: Page) =>
  page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null)

const toCheckoutButton = (page: Page) => page.getByRole('button', { name: 'PRZEJDŹ DO KASY' })

/** Clicks „Koszyk” until the drawer is on screen (the first click can land before hydration). */
async function openDrawer(page: Page) {
  await expect(async () => {
    await page.getByTestId('cart-trigger').click({ timeout: 2000 })
    await expect(toCheckoutButton(page)).toBeInViewport({ timeout: 1500 })
  }).toPass({ timeout: 40_000 })
}

async function openCheckout(page: Page, width = 390, height = 800) {
  await page.setViewportSize({ width, height })
  await page.goto('/sklep/zamowienie', { waitUntil: 'domcontentloaded' })
  await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
  await hideDevOverlay(page)
}

const VALID = {
  firstName: 'Jan', lastName: 'Kowalski', email: 'jan.kowalski@example.com', phone: '600 700 800',
  street: 'Testowa 1', city: 'Kraków', zip: '30-001',
}
const LABELS: [keyof typeof VALID, RegExp][] = [
  ['firstName', /Imię/], ['lastName', /Nazwisko/], ['email', /Email/], ['phone', /Telefon/],
  ['street', /Ulica i numer/], ['city', /Miasto/], ['zip', /Kod pocztowy/],
]
const form = (page: Page) => page.locator('#checkout-form')
const field = (page: Page, name: keyof typeof VALID) => form(page).getByLabel(LABELS.find(l => l[0] === name)![1])

async function fillCheckout(page: Page, over: Partial<typeof VALID> = {}) {
  const values = { ...VALID, ...over }
  for (const [name] of LABELS) await field(page, name).fill(values[name])
  await page.getByTestId('shipping-method-dhl').click()
  await page.getByTestId('terms-acceptance').locator('input').check()
}

/** Checkout requests of the page get their own client address (rate limit), nothing else changes. */
const ownAddress = (page: Page) =>
  page.route('**/api/shop/checkout', route =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': uniqueIp() } }))

async function shot(page: Page, name: string) {
  await page.waitForTimeout(2000) // scroll-triggered animations
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png` })
}

// ── 1. Header search ─────────────────────────────────────────────────────────────────────────

test.describe('HA-3.16 — header search', () => {
  for (const width of [1440, 390]) {
    test(`${width} px: after Enter the first result is in view and the phrase stays in the field`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.setViewportSize({ width, height: 800 })
      const headerField = async () => {
        if (width >= 1240) return page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' })
        const mobile = page.getByTestId('header-search-mobile').getByRole('combobox', { name: 'Szukaj w sklepie' })
        await expect(async () => {
          if (!(await mobile.isVisible()) || !(await mobile.evaluate(el => el === document.activeElement))) {
            await page.getByRole('button', { name: 'Szukaj', exact: true }).click({ timeout: 2000 })
          }
          await expect(mobile).toBeFocused({ timeout: 1500 })
        }).toPass({ timeout: 30_000 })
        return mobile
      }

      // from the listing (a full page load) and from a product page (in-app navigation)
      for (const start of ['/sklep', `/sklep/${OWN.id}`]) {
        await page.goto(start, { waitUntil: 'domcontentloaded' })
        await hideDevOverlay(page)
        await expect(async () => {
          const input = await headerField()
          await input.fill('plecak')
          await input.press('Enter')
          await page.waitForURL(/[?&]q=plecak/, { timeout: 5000, waitUntil: 'commit' })
        }).toPass({ timeout: 40_000 })

        expect(new URL(page.url()).hash, `lands on the results, from ${start}`).toBe('#wyniki')
        const first = page.getByTestId('product-card').first()
        await expect(first, `first result in view, from ${start}`).toBeInViewport({ ratio: 0.5, timeout: 30_000 })
        await expect(first).toContainText(/plecak/i)
        // not at the top of the page any more: the hero is above the screen
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100)

        if (width >= 1240) {
          const input = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' })
          await expect(input).toHaveValue('plecak')
          await expect(input).toBeInViewport()
        } else {
          // on a phone the header field is folded away; the listing's own field shows the phrase…
          const listingField = page.getByRole('combobox', { name: 'Szukaj produktu' })
          await expect(listingField).toHaveValue('plecak')
          await expect(listingField).toBeInViewport()
          // …and the header field holds it when opened again
          await expect(page.locator('#header-search-q-mobile')).toHaveValue('plecak')
        }
        if (start === '/sklep') await shot(page, `search-after-enter-${width}`)
      }
    })
  }

  // Found by a flaky run of the test above: text typed while the scripts were still loading stayed
  // in the field but not in React state, and Enter after hydration searched for nothing.
  test('typed before the page scripts are ready, Enter after they are: the search still happens', async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1440, height: 800 })
    // hold the scripts back, so the text is in the field before React takes the page over
    await page.route('**/_next/static/**', async route => {
      await new Promise(resolve => setTimeout(resolve, 2500))
      await route.continue()
    })
    for (const start of [`/sklep/${OWN.id}`, '/sklep']) {
      await page.goto(start, { waitUntil: 'domcontentloaded' })
      const input = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' })
      const hydrated = () => input.evaluate(el => Object.keys(el).some(k => k.startsWith('__reactFiber') || k.startsWith('__reactProps')))
      await input.fill('plecak')
      expect(await hydrated(), `typed before the scripts ran, on ${start}`).toBe(false)
      await expect.poll(hydrated, { timeout: 60_000 }).toBe(true)

      // the field's owner knows the text now: ↓ opens suggestions for it…
      await input.press('ArrowDown')
      await expect(page.getByTestId('search-suggestions').getByTestId('suggestion-item').first(), `suggestions on ${start}`).toBeVisible({ timeout: 30_000 })
      await expect(input).toHaveValue('plecak')
      // …and Enter searches for what the field shows
      await input.press('Enter')
      await page.waitForURL(/[?&]q=plecak/, { timeout: 30_000, waitUntil: 'commit' })
      const url = new URL(page.url())
      expect(url.pathname + url.search + url.hash, `from ${start}`).toBe('/sklep?q=plecak#wyniki')
    }
  })

  test('Enter before the page scripts run: the plain form submit carries #wyniki too', async ({ browser }) => {
    // Without scripts the browser submits the form itself. Only the address is checked here —
    // with scripts off the page keeps the listing in a hidden, not yet revealed part of the HTML.
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 800 } })
    const page = await context.newPage()
    try {
      await page.goto('/sklep', { waitUntil: 'domcontentloaded' })
      const input = page.getByTestId('header-search').first().locator('input[name="q"]')
      await input.fill('plecak')
      await input.press('Enter')
      await page.waitForURL(/[?&]q=plecak/, { timeout: 30_000 })
      const url = new URL(page.url())
      expect(url.pathname + url.search + url.hash).toBe('/sklep?q=plecak#wyniki')
    } finally {
      await context.close()
    }
  })

  test('the field follows the URL: clearing the phrase in the listing empties the header field', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 })
    await page.goto('/sklep?q=plecak', { waitUntil: 'domcontentloaded' })
    const input = page.getByTestId('header-search').getByRole('combobox', { name: 'Szukaj w sklepie' })
    await expect(input).toHaveValue('plecak')
    await expect(async () => {
      await page.getByRole('button', { name: 'Wyczyść wyszukiwanie' }).click({ timeout: 2000 })
      await expect(page).not.toHaveURL(/q=plecak/, { timeout: 3000 })
    }).toPass({ timeout: 30_000 })
    await expect(input).toHaveValue('')
  })
})

// ── 2. Cart drawer everywhere ────────────────────────────────────────────────────────────────

test.describe('HA-3.16 — „Koszyk” opens the cart on every page', () => {
  for (const [name, path] of [
    ['checkout', '/sklep/zamowienie'],
    ['order page', ORDER_PAGE],
    ['company page /uslugi', '/uslugi'],
    ['home page', '/'],
  ] as const) {
    test(`${name}: the drawer opens, shows the product and closes`, async ({ page, context, request }) => {
      test.setTimeout(90_000)
      await seedCart(context, request, [[OWN, 1]])
      await page.setViewportSize({ width: 1440, height: 800 })
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await hideDevOverlay(page)
      await openDrawer(page)
      await expect(page.getByTestId('cart-line-name').filter({ hasText: OWN.name })).toBeInViewport()
      if (name === 'checkout') await shot(page, 'drawer-on-checkout-1440')
      await page.getByRole('button', { name: 'Zamknij koszyk' }).click()
      await expect(toCheckoutButton(page)).not.toBeInViewport()
    })
  }

  test('checkout, 390 px: quantity and removal in the drawer recalculate the summary at once', async ({ page, context, request }) => {
    const [own, supplier] = await seedCart(context, request, [[OWN, 1], [SUPPLIER, 1]])
    await openCheckout(page, 390)
    const total = page.getByTestId('summary-total')
    await expect(page.getByTestId('checkout-line-name')).toHaveCount(2)
    await expect(total).toHaveText(`${fmt(own.product.price + supplier.product.price)} PLN`)

    await openDrawer(page)
    const ownLine = page.getByTestId('cart-drawer').locator('li').filter({ hasText: OWN.name })
    await ownLine.getByRole('button', { name: 'Zwiększ ilość' }).click()
    await expect(total).toHaveText(`${fmt(own.product.price * 2 + supplier.product.price)} PLN`)
    await expect(page.getByTestId('checkout-line-price').first()).toHaveText(`${fmt(own.product.price * 2)} PLN`)

    await ownLine.getByRole('button', { name: 'Usuń z koszyka' }).click()
    await expect(page.getByTestId('checkout-line-name')).toHaveCount(1)
    await expect(total).toHaveText(`${fmt(supplier.product.price)} PLN`)
  })
})

test.describe('HA-3.16 — logged-in customer', () => {
  // Seed account A of HA-3.19 (supabase/seed.sql: konto-a@example.com, Anna Testowa, confirmed).
  // The test signs in the way a customer does and creates nothing, so there is nothing to clean
  // up. (The local auth server refuses the service-role key on its admin API, and since HA-3.19
  // a sign-up needs the confirmation e-mail — an account made from the test is not an option.)
  async function login(page: Page) {
    await page.goto('/konto/login', { waitUntil: 'domcontentloaded' })
    await expect(async () => {
      await signIn(page, SEED_A.email, SEED_PASSWORD)
      await page.waitForURL(url => url.pathname === '/konto', { timeout: 10_000 })
    }).toPass({ timeout: 45_000 })
  }

  test('„Moje zamówienia”: „Koszyk” opens the drawer', async ({ page, context, request }) => {
    test.setTimeout(120_000)
    await seedCart(context, request, [[OWN, 1]])
    await page.setViewportSize({ width: 1440, height: 800 })
    await login(page)
    await page.goto('/konto/zamowienia', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Zamówienia' })).toBeVisible({ timeout: 20_000 })
    await hideDevOverlay(page)
    await openDrawer(page)
    await expect(page.getByTestId('cart-line-name').filter({ hasText: OWN.name })).toBeInViewport()
  })

  test('checkout: account data fills the empty fields only, never what the customer typed', async ({ page, context, request }) => {
    test.setTimeout(120_000)
    await seedCart(context, request, [[OWN, 1]])
    await login(page)
    await openCheckout(page, 1280)
    await expect(field(page, 'email')).toHaveValue(SEED_A.email, { timeout: 15_000 })
    await expect(field(page, 'firstName')).toHaveValue('Anna')
    await field(page, 'firstName').fill('Zenon')
    await field(page, 'phone').fill('601 601 601')
    await expect.poll(() => page.evaluate(k => sessionStorage.getItem(k) ?? '', FORM_KEY)).toContain('Zenon')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
    await expect(field(page, 'lastName')).toHaveValue('Testowa')
    await expect(field(page, 'firstName')).toHaveValue('Zenon')
    await expect(field(page, 'phone')).toHaveValue('601 601 601')
  })
})

// ── 3. Checkout errors on a phone ────────────────────────────────────────────────────────────

test.describe('HA-3.16 — checkout errors at 390 px', () => {
  test('postcode 30001 and phone abc: the field is in view, marked, with its message next to it', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    let sent = 0
    await page.route('**/api/shop/checkout', route => { sent++; return route.abort() })
    await openCheckout(page, 390)
    await fillCheckout(page, { phone: 'abc', zip: '30001' })
    await page.getByTestId('place-order').click()

    // the first problem from the top: the phone
    const phone = field(page, 'phone')
    await expect(phone).toHaveAttribute('aria-invalid', 'true')
    await expect(phone).toBeInViewport({ ratio: 1 })
    const phoneMessage = page.getByText('Podaj numer telefonu — przewoźnik wysyła na niego powiadomienia')
    await expect(phoneMessage).toBeInViewport({ ratio: 1 })
    expect(await phone.getAttribute('aria-describedby')).toBe(await phoneMessage.getAttribute('id'))
    // the postcode is marked at the same time, the valid fields are not
    await expect(field(page, 'zip')).toHaveAttribute('aria-invalid', 'true')
    await expect(field(page, 'city')).not.toHaveAttribute('aria-invalid', 'true')
    await shot(page, 'checkout-error-phone-390')

    // typing clears the mark of that field
    await phone.fill('600 700 800')
    await expect(phone).not.toHaveAttribute('aria-invalid', 'true')
    await page.getByTestId('place-order').scrollIntoViewIfNeeded()
    await page.getByTestId('place-order').click()

    const zip = field(page, 'zip')
    await expect(zip).toHaveAttribute('aria-invalid', 'true')
    await expect(zip).toBeInViewport({ ratio: 1 })
    await expect(page.getByText('Nieprawidłowy kod pocztowy (format: 00-000)')).toBeInViewport({ ratio: 1 })
    await shot(page, 'checkout-error-postcode-390')
    expect(sent, 'nothing is sent while the form has errors').toBe(0)
  })

  test('whitespace-only name, street and city get a message next to the field', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    await page.route('**/api/shop/checkout', route => route.abort())
    await openCheckout(page, 390)
    await fillCheckout(page, { firstName: '   ', lastName: '  ', street: ' ', city: '    ' })
    await page.getByTestId('place-order').click()
    for (const [name, message] of [
      ['firstName', 'Podaj imię'], ['lastName', 'Podaj nazwisko'], ['street', 'Podaj ulicę i numer'], ['city', 'Podaj miasto'],
    ] as const) {
      await expect(field(page, name)).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByTestId(`checkout-${name}-error`)).toHaveText(message)
    }
    await expect(field(page, 'firstName')).toBeInViewport({ ratio: 1 })
  })

  test('fields stop at their length limit', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    await openCheckout(page, 390)
    for (const [name, max] of [['firstName', 75], ['lastName', 80], ['email', 150], ['phone', 20], ['street', 150], ['city', 100], ['zip', 10]] as const) {
      await expect(field(page, name)).toHaveAttribute('maxlength', String(max))
    }
    await field(page, 'city').pressSequentially('x'.repeat(105), { delay: 0 })
    expect((await field(page, 'city').inputValue()).length).toBe(100)
  })

  test('after „Złóż zamówienie” „Tworzenie zamówienia…” is in view, then the refusal is', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    await page.route('**/api/shop/checkout', async route => {
      await new Promise(resolve => setTimeout(resolve, 4000))
      await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'Testowa odmowa serwera' }) })
    })
    await openCheckout(page, 390)
    await fillCheckout(page)
    await page.getByTestId('place-order').scrollIntoViewIfNeeded()
    await page.getByTestId('place-order').click()
    await expect(page.getByText('Tworzenie zamówienia...')).toBeInViewport({ ratio: 1, timeout: 3000 })
    await page.screenshot({ path: `${SHOT_DIR}/checkout-processing-390.png` })
    await expect(page.getByText('Testowa odmowa serwera')).toBeInViewport({ ratio: 1, timeout: 10_000 })
    await shot(page, 'checkout-refusal-390')
    // nothing typed is lost
    await expect(field(page, 'street')).toHaveValue(VALID.street)
  })

  test('a field refused by the server is marked the same way', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    // The browser's own check passes; the request is changed on the way, as a tampered client would.
    await page.route('**/api/shop/checkout', route => {
      const body = route.request().postDataJSON()
      body.shipping.city = '   '
      return route.continue({ postData: JSON.stringify(body), headers: { ...route.request().headers(), 'x-forwarded-for': uniqueIp() } })
    })
    await openCheckout(page, 390)
    await fillCheckout(page)
    await page.getByTestId('place-order').click()
    const city = field(page, 'city')
    await expect(city).toHaveAttribute('aria-invalid', 'true', { timeout: 15_000 })
    await expect(city).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('checkout-city-error')).toHaveText('Podaj miasto')
    await expect(page.getByTestId('checkout-city-error')).toBeInViewport({ ratio: 1 })
  })

  // Review round 1 (tj 2026-12-21, point 4): an empty required field gets the form's own message,
  // not the browser's bubble — the submit has to reach the form for the field to be marked.
  test('delivery, empty city: own message next to the field, marked, in view, nothing sent', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    let sent = 0
    await page.route('**/api/shop/checkout', route => { sent++; return route.abort() })
    await openCheckout(page, 390)
    await fillCheckout(page, { city: '' })
    await page.getByTestId('place-order').click()

    const city = field(page, 'city')
    await expect(city).toHaveAttribute('aria-invalid', 'true')
    await expect(city).toBeInViewport({ ratio: 1 })
    const message = page.getByTestId('checkout-city-error')
    await expect(message).toHaveText('Podaj miasto')
    await expect(message).toBeInViewport({ ratio: 1 })
    expect(await city.getAttribute('aria-describedby')).toBe(await message.getAttribute('id'))
    // the other fields are filled in, so only the city is marked
    await expect(form(page).locator('[aria-invalid="true"]')).toHaveCount(1)
    await shot(page, 'checkout-empty-city-390')
    expect(sent, 'no order while a required field is empty').toBe(0)
  })

  test('pickup, empty first name: own message next to the field, marked, in view, nothing sent', async ({ page, context, request }) => {
    await seedCart(context, request, [[LICENSE, 1]])
    let sent = 0
    await page.route('**/api/shop/checkout', route => { sent++; return route.abort() })
    await openCheckout(page, 390)
    await expect(page.getByTestId('pickup-confirmation')).toBeVisible()
    await expect(page.getByTestId('shipping-methods')).toHaveCount(0)
    await field(page, 'lastName').fill(VALID.lastName)
    await field(page, 'email').fill(VALID.email)
    await page.getByTestId('pickup-confirmation').locator('input').check()
    await page.getByTestId('terms-acceptance').locator('input').check()
    await page.getByTestId('place-order').scrollIntoViewIfNeeded()
    await page.getByTestId('place-order').click()

    const firstName = field(page, 'firstName')
    await expect(firstName).toHaveAttribute('aria-invalid', 'true')
    await expect(firstName).toBeInViewport({ ratio: 1 })
    const message = page.getByTestId('checkout-firstName-error')
    await expect(message).toHaveText('Podaj imię')
    await expect(message).toBeInViewport({ ratio: 1 })
    await expect(form(page).locator('[aria-invalid="true"]')).toHaveCount(1)
    await shot(page, 'checkout-empty-first-name-pickup-390')
    expect(sent, 'no order while a required field is empty').toBe(0)
  })
})

// ── 4. Server-side validation and the kept form ──────────────────────────────────────────────

test.describe('HA-3.16 — the server refuses what the browser would', () => {
  const body = (over: { shipping?: Record<string, unknown>; items?: unknown[] } = {}) => ({
    items: over.items ?? [{ product_id: OWN.id, quantity: 1 }],
    terms_accepted: true,
    shipping: { ...VALID, phone: '600700800', ...over.shipping },
    idempotency_key: crypto.randomUUID(),
    fulfillment_route: 'own',
    shipping_method: 'dhl',
  })
  const post = (request: APIRequestContext, data: unknown) =>
    request.post('/api/shop/checkout', { data, headers: { 'x-forwarded-for': uniqueIp() } })
  const orderCount = async () => {
    const { count, error } = await admin.from('orders').select('id', { count: 'exact', head: true })
    if (error) throw error
    return count ?? 0
  }
  const INTERNAL = /shop_products|source_warehouse|price_purchase|select |insert |\bat \w+ \(|constraint|violates/i

  test('whitespace-only fields, sent directly → 400 naming the field, no order', async ({ request }) => {
    const before = await orderCount()
    for (const [name, message] of [
      ['firstName', 'Podaj imię'], ['lastName', 'Podaj nazwisko'], ['street', 'Podaj ulicę i numer'], ['city', 'Podaj miasto'],
    ] as const) {
      const res = await post(request, body({ shipping: { [name]: ' \t  ' } }))
      expect(res.status(), name).toBe(400)
      const json = await res.json()
      expect(json).toEqual({ error: message, field: name })
    }
    expect(await orderCount()).toBe(before)
  })

  test('201 characters and more, sent directly → 400 naming the field and its limit, no order', async ({ request }) => {
    const before = await orderCount()
    for (const [name, value, message] of [
      ['firstName', 'a'.repeat(201), 'Imię: najwyżej 75 znaków'],
      ['lastName', 'b'.repeat(201), 'Nazwisko: najwyżej 80 znaków'],
      ['street', 'c'.repeat(201), 'Ulica i numer: najwyżej 150 znaków'],
      ['city', 'd'.repeat(201), 'Miasto: najwyżej 100 znaków'],
      ['email', `${'e'.repeat(195)}@example.com`, 'Email: najwyżej 150 znaków'],
    ] as const) {
      const res = await post(request, body({ shipping: { [name]: value } }))
      expect(res.status(), name).toBe(400)
      const json = await res.json()
      expect(json).toEqual({ error: message, field: name })
      expect(json.error).not.toMatch(INTERNAL)
    }
    // the limit itself still passes validation: 75 characters is a valid first name
    expect(await orderCount()).toBe(before)
  })

  test('21 units of one product, sent directly → 400 naming the product and the limit, no order', async ({ request }) => {
    const before = await orderCount()
    const expected = `Produkt "${OWN.name}": maksymalnie 20 szt. w jednym zamówieniu`
    for (const items of [
      [{ product_id: OWN.id, quantity: 21 }],
      [{ product_id: OWN.id, quantity: 11 }, { product_id: OWN.id, quantity: 10 }], // the same product on two lines
    ]) {
      const res = await post(request, body({ items }))
      expect(res.status()).toBe(400)
      const json = await res.json()
      expect(json.error).toBe(expected)
      expect(json.error).not.toMatch(INTERNAL)
    }
    for (const shipping of [null, 'x', { firstName: 5 }]) {
      const res = await post(request, { ...body(), shipping })
      expect(res.status()).toBe(400)
      expect((await res.json()).error).toBe('Nieprawidłowe dane kontaktowe')
    }
    expect(await orderCount()).toBe(before)
  })

  test('an accepted order stores trimmed values and only the known fields', async ({ request }) => {
    const res = await post(request, body({
      shipping: { firstName: '  Jan ', city: ' Kraków  ', street: 'x'.repeat(150), internal_note: 'should not be stored' },
    }))
    expect(res.status(), await res.text()).toBe(200)
    const { order_id } = await res.json()
    const { data: order } = await admin.from('orders').select('shipping_address, fulfillment_route').eq('id', order_id).single()
    try {
      expect(order?.shipping_address).toEqual({ ...VALID, phone: '600700800', street: 'x'.repeat(150) })
      expect(order?.fulfillment_route).toBe('own') // routes are untouched by HA-3.16
    } finally {
      await admin.from('order_payments').delete().eq('order_id', order_id)
      await admin.from('orders').delete().eq('id', order_id)
    }
  })
})

test.describe('HA-3.16 — the checkout form survives a refresh', () => {
  test('typed data and the delivery method are back after a reload, in this tab only; gone after the order', async ({ page, context, request }) => {
    test.setTimeout(120_000)
    await seedCart(context, request, [[OWN, 1]])
    await ownAddress(page)
    await openCheckout(page, 390)
    await fillCheckout(page, { email: 'refresh-316@example.com' })
    await expect.poll(() => page.evaluate(k => sessionStorage.getItem(k) ?? '', FORM_KEY)).toContain('refresh-316@example.com')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
    for (const [name] of LABELS) await expect(field(page, name)).toHaveValue(name === 'email' ? 'refresh-316@example.com' : VALID[name])
    await expect(page.getByTestId('shipping-method-dhl').locator('input')).toBeChecked()
    // consent is given again on every visit
    await expect(page.getByTestId('terms-acceptance').locator('input')).not.toBeChecked()
    await field(page, 'city').scrollIntoViewIfNeeded()
    await shot(page, 'checkout-after-refresh-390')

    // per-tab storage only: not in a cookie, not in the URL, not in localStorage
    expect(page.url()).not.toContain('refresh-316')
    expect(JSON.stringify(await context.cookies())).not.toContain('refresh-316')
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('refresh-316')
    const other = await context.newPage()
    await other.goto('/sklep/zamowienie', { waitUntil: 'domcontentloaded' })
    expect(await other.evaluate(k => sessionStorage.getItem(k), FORM_KEY)).toBeNull()
    await other.close()

    // a placed order clears it
    await page.getByTestId('terms-acceptance').locator('input').check()
    const created = page.waitForResponse(r => r.url().includes('/api/shop/checkout') && r.request().method() === 'POST')
    await page.getByTestId('place-order').click()
    expect((await created).status()).toBe(200)
    // HA-3.17: the browser leaves for the payment page at once — the order id is in its URL.
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    const order_id = page.url().match(/mock\/([0-9a-f-]{36})/)![1]
    try {
      expect(await page.evaluate(k => sessionStorage.getItem(k), FORM_KEY)).toBeNull()
      await page.goto('/sklep/zamowienie', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1500)
      expect(await page.evaluate(k => sessionStorage.getItem(k) ?? '', FORM_KEY)).not.toContain('refresh-316')
    } finally {
      await admin.from('order_payments').delete().eq('order_id', order_id)
      await admin.from('orders').delete().eq('id', order_id)
    }
  })
})

// ── 5. Quantity limit in the cart ────────────────────────────────────────────────────────────

test.describe('HA-3.16 — at most 20 units of one product', () => {
  const line = (page: Page, name: string) => page.getByTestId('cart-drawer').locator('li').filter({ hasText: name })

  test('the cart stops at 20 and says so; the product page and the card stop too', async ({ page, context, request }) => {
    test.setTimeout(90_000)
    await seedCart(context, request, [[OWN, 19]])
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto(`/sklep/${OWN.id}`, { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    await openDrawer(page)
    const own = line(page, OWN.name)
    await expect(own.getByTestId('cart-qty')).toHaveText('19')
    await expect(own.getByTestId('cart-qty-limit')).toHaveCount(0)
    await own.getByRole('button', { name: 'Zwiększ ilość' }).click()
    await expect(own.getByTestId('cart-qty')).toHaveText('20')
    await expect(own.getByRole('button', { name: 'Zwiększ ilość' })).toBeDisabled()
    await expect(own.getByText('Maks. 20 szt. jednego produktu')).toBeInViewport()
    await shot(page, 'cart-limit-390')
    await page.getByRole('button', { name: 'Zamknij koszyk' }).click()
    // the product page does not add a 21st
    await expect(page.getByTestId('pdp-add')).toBeDisabled()
    await expect(page.getByTestId('pdp-add')).toHaveText('[ LIMIT W KOSZYKU ]')
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hydra-cart')!)[0].quantity)).toBe(20)
  })

  test('a cart saved with more than 20 is brought down to 20; stock below 20 still wins', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 50], [SUPPLIER, 18]])
    await page.setViewportSize({ width: 1440, height: 800 })
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    await openDrawer(page)
    await expect(line(page, OWN.name).getByTestId('cart-qty')).toHaveText('20')
    await expect(line(page, OWN.name).getByText('Maks. 20 szt. jednego produktu')).toBeVisible()
    // 18 in stock: the plus stops at the stock, without the 20-unit note
    const supplier = line(page, SUPPLIER.name)
    await expect(supplier.getByTestId('cart-qty')).toHaveText('18')
    await expect(supplier.getByRole('button', { name: 'Zwiększ ilość' })).toBeDisabled()
    await expect(supplier.getByTestId('cart-qty-limit')).toHaveCount(0)
  })
})

// ── 6. The same availability on the product page, in the cart and in the checkout ────────────

test.describe('HA-3.16 — one availability message', () => {
  test('database: the two seed products are own stock and supplier stock', async () => {
    const { data, error } = await admin.from('shop_products').select('id, source_warehouse, stock').in('id', [OWN.id, SUPPLIER.id]).order('id')
    if (error) throw error
    expect(data).toEqual([
      { id: OWN.id, source_warehouse: 'own', stock: 45 },
      { id: SUPPLIER.id, source_warehouse: 'sharg', stock: 18 },
    ])
  })

  for (const [name, seed, pdp, source, cart, timing] of [
    ['own stock', OWN, 'W MAGAZYNIE · 45 SZT. DOSTĘPNYCH', 'own', 'Wysyłka z magazynu własnego', 'Szybka realizacja'],
    ['supplier stock', SUPPLIER, 'ZAMÓWIENIE U DOSTAWCY · 18 SZT. · DŁUŻSZY CZAS REALIZACJI', 'supplier', 'Zamówienie u dostawcy — wysyłka przez Hydra Arms', 'Dłuższy czas realizacji'],
  ] as const) {
    test(`${name}: product page, cart and checkout agree`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize({ width: 390, height: 800 })
      await page.goto(`/sklep/${seed.id}`, { waitUntil: 'domcontentloaded' })
      await hideDevOverlay(page)
      const stock = page.getByTestId('pdp-stock')
      await expect(stock).toHaveText(pdp)
      await expect(stock).toHaveAttribute('data-stock-source', source)
      await stock.scrollIntoViewIfNeeded()
      await shot(page, `availability-product-page-${source}-390`)

      // add through the page itself, as a customer does
      await expect(async () => {
        await page.getByTestId('pdp-add').click({ timeout: 2000 })
        await expect.poll(() => page.evaluate(() => localStorage.getItem('hydra-cart') ?? ''), { timeout: 2000 }).toContain(String(seed.id))
      }).toPass({ timeout: 30_000 })
      if (!(await toCheckoutButton(page).isVisible())) await openDrawer(page)
      await expect(toCheckoutButton(page)).toBeInViewport()
      await expect(page.getByTestId('cart-availability')).toContainText(cart)
      // the cart shows the message in full (tj 2026-12-21): nothing is shortened, the timing is under the name
      const label = page.getByTestId('cart-availability-label')
      const time = page.getByTestId('cart-availability-timing')
      await expect(label).toHaveText(cart)
      await expect(time).toHaveText(timing)
      for (const part of [label, time]) {
        await expect(part).toBeInViewport({ ratio: 1 })
        expect(await part.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis'), 'shown in full').toBe(true)
      }
      const [labelBox, timeBox] = [await label.boundingBox(), await time.boundingBox()]
      expect(timeBox!.y, 'timing under the name').toBeGreaterThanOrEqual(labelBox!.y + labelBox!.height - 1)
      await shot(page, `availability-cart-${source}-390`)

      await toCheckoutButton(page).click()
      await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
      await expect(page.getByTestId('checkout-availability')).toContainText(cart)
      await page.getByTestId('checkout-availability').scrollIntoViewIfNeeded()
      await shot(page, `availability-checkout-${source}-390`)
    })
  }

  // Review round 1 (tj 2026-12-21, point 3): the pickup row — the mixed-cart notice included —
  // is shown in full like the supplier row: whole label, timing on the line below.
  const PICKUP_ROWS: { name: string; lines: [SeedProduct, number][]; label: string; file: string; mixed: boolean }[] = [
    { name: 'pickup-only product', lines: [[LICENSE, 1]], label: 'Odbiór osobisty w Hydra Arms', file: 'cart-pickup-390', mixed: false },
    { name: 'mixed cart', lines: [[LICENSE, 1], [OWN, 1]], label: 'Część produktów wymaga odbioru osobistego w Hydra Arms', file: 'cart-mixed-390', mixed: true },
  ]
  for (const { name, lines, label, file, mixed } of PICKUP_ROWS) {
    test(`${name}: the drawer shows the pickup message in full at 390 px, timing under it`, async ({ page, context, request }) => {
      await seedCart(context, request, lines)
      await page.setViewportSize({ width: 390, height: 800 })
      await page.goto('/sklep', { waitUntil: 'domcontentloaded' })
      await hideDevOverlay(page)
      await openDrawer(page)

      const row = page.getByTestId('cart-availability')
      const text = row.getByText(label, { exact: true })
      const time = row.getByText('Do uzgodnienia', { exact: true })
      const parts = [text, time]
      if (mixed) parts.push(page.getByTestId('cart-drawer').getByText('Możliwość podziału zamówienia przy składaniu', { exact: true }))
      for (const part of parts) {
        await expect(part).toBeInViewport({ ratio: 1 })
        expect(await part.evaluate(el => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textOverflow !== 'ellipsis'), `"${await part.textContent()}" shown in full`).toBe(true)
      }
      const [textBox, timeBox] = [await text.boundingBox(), await time.boundingBox()]
      expect(timeBox!.y, 'timing under the label').toBeGreaterThanOrEqual(textBox!.y + textBox!.height - 1)
      await shot(page, file)
    })
  }
})

// ── 7. Product page: related products and the permit information ─────────────────────────────

test.describe('HA-3.16 — product page', () => {
  test('„Więcej z kategorii” shows products of that category only', async ({ page }) => {
    const { data } = await admin.from('shop_products').select('id').eq('category_id', SUPPLIER.category).eq('is_active', true).neq('id', SUPPLIER.id)
    const sameCategory = (data ?? []).map(p => p.id).sort()
    expect(sameCategory.length).toBeGreaterThan(0)
    expect(sameCategory.length).toBeLessThanOrEqual(4)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/sklep/${SUPPLIER.id}`, { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    const heading = page.getByText('Więcej z kategorii: Plecaki i torby')
    await expect(heading).toBeVisible({ timeout: 20_000 })
    const shown = await page.getByTestId('product-card').evaluateAll(els => els.map(e => Number(e.getAttribute('data-product-id'))).sort())
    expect(shown).toEqual(sameCategory)
    await heading.scrollIntoViewIfNeeded()
    await shot(page, 'related-same-category-1440')
  })

  test('a product alone in its category has no „Więcej z kategorii” section', async ({ page }) => {
    const { count } = await admin.from('shop_products').select('id', { count: 'exact', head: true })
      .eq('category_id', ALONE.category).eq('is_active', true)
    expect(count).toBe(1)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/sklep/${ALONE.id}`, { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    await expect(page.getByRole('heading', { name: ALONE.name })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/Więcej z kategorii/)).toHaveCount(0)
    await expect(page.getByText('Inne produkty')).toHaveCount(0)
    await expect(page.getByTestId('product-card')).toHaveCount(0)
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    await shot(page, 'related-absent-1440')
  })

  test('a permit product says „Wymaga pozwolenia”, in the words of its card', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto(`/sklep?q=${encodeURIComponent('Wiatrówka testowa')}`, { waitUntil: 'domcontentloaded' })
    const card = page.locator(`[data-testid="product-card"][data-product-id="${LICENSE.id}"]`)
    await expect(card.getByText('Wymaga pozwolenia', { exact: true })).toBeVisible({ timeout: 20_000 })

    await page.goto(`/sklep/${LICENSE.id}`, { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    const notice = page.getByTestId('pdp-license')
    await expect(notice).toBeVisible({ timeout: 20_000 })
    await expect(notice).toHaveText('⚠ Wymaga pozwolenia')
    await notice.scrollIntoViewIfNeeded()
    await shot(page, 'permit-product-page-390')

    // a product without the requirement has no such line
    await page.goto(`/sklep/${OWN.id}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('pdp-stock')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('pdp-license')).toHaveCount(0)
  })
})

// ── 8. One way of writing the currency ───────────────────────────────────────────────────────

test.describe('HA-3.16 — prices say PLN', () => {
  const ZL = /\d\s*zł(?![\p{L}])/u

  test('listing with a price filter and search suggestions: PLN, never „zł”', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/sklep?min=100&max=500', { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    await expect(page.getByTestId('active-filters')).toContainText('Cena: 100–500 PLN', { timeout: 20_000 })
    await expect(page.getByTestId('product-card').first()).toBeVisible()

    const input = page.getByRole('combobox', { name: 'Szukaj produktu' })
    const prices = page.getByTestId('suggestion-item').getByTestId('suggestion-price')
    await expect(async () => {
      await input.fill('')
      await input.pressSequentially('plecak')
      await expect(prices.first()).toBeVisible({ timeout: 4000 })
    }).toPass({ timeout: 30_000 })
    for (const text of await prices.allTextContents()) expect(text).toMatch(/^\d[\d\s]*,\d{2} PLN$/)
    await shot(page, 'currency-listing-1440')

    const text = await page.locator('body').innerText()
    expect(text).toMatch(/\d,\d{2}\s*PLN/)
    expect(text.match(ZL)).toBeNull()
    // the price range inputs are labelled with the same currency
    await expect(page.locator('aside, [data-testid="filters-sidebar"]').getByText('PLN', { exact: true }).first()).toBeVisible()
  })

  test('product page, cart and checkout: PLN, never „zł”', async ({ page, context, request }) => {
    await seedCart(context, request, [[OWN, 1]])
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/sklep/${OWN.id}`, { waitUntil: 'domcontentloaded' })
    await hideDevOverlay(page)
    await openDrawer(page)
    for (const where of ['product page + cart', 'checkout']) {
      const text = await page.locator('body').innerText()
      expect(text, where).toMatch(/\d,\d{2}\s*PLN/)
      expect(text.match(ZL), where).toBeNull()
      if (where !== 'checkout') {
        await toCheckoutButton(page).click()
        await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
      }
    }
  })
})
