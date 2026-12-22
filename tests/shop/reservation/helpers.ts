/** HA-3.17 · shared by the payment-return and reservation specs. Local stack and mocks only. */
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { createHmac } from 'crypto'
import { signUpConfirmed, uniqueEmail } from '../account/helpers'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
export const SYNC_SECRET = process.env.SYNC_SECRET ?? 'local-sync-secret-dev'
export const SHOTS = '.playwright-mcp/ha-3.17'

export const UNPAID = 'Zamówienie czeka na płatność'
export const WAITING = 'Płatność w toku — potwierdzimy mailem'
export const PAID = 'Płatność potwierdzona'
export const RESERVED = 'Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie'

export const SHIPPING = {
  firstName: 'Test', lastName: 'Tester', email: 'test@example.com', phone: '123456789',
  street: 'Testowa 1', city: 'Kraków', zip: '30-001',
}

export async function rest(path: string, init: { method?: string; json?: unknown } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method ?? 'GET',
    headers: {
      apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json', Prefer: 'return=representation',
    },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  })
  expect(res.ok, `${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status} ${res.ok ? '' : await res.text()}`).toBe(true)
  return res.json()
}

export interface Attempt { id: string; p24_session_id: string; amount_grosz: number; currency: string; status: string }
export const attemptsOf = (orderId: string): Promise<Attempt[]> =>
  rest(`order_payments?order_id=eq.${orderId}&select=id,p24_session_id,amount_grosz,currency,status&order=created_at.asc`)
export const orderOf = async (orderId: string) => (await rest(`orders?id=eq.${orderId}&select=*`))[0]

const octet = () => Math.floor(Math.random() * 254) + 1
export const ip = () => ({ 'x-forwarded-for': `10.17.${octet()}.${octet()}` })

export type Line = { product_id: number; quantity: number }
export function postCheckout(request: APIRequestContext, items: Line[], route: 'own' | 'sourced' | 'pickup', extra: Record<string, unknown> = {}) {
  return request.post('/api/shop/checkout', {
    data: {
      items, terms_accepted: true, shipping: SHIPPING, idempotency_key: crypto.randomUUID(),
      fulfillment_route: route, shipping_method: route === 'pickup' ? 'pickup' : 'dhl',
      ...(route === 'pickup' ? { pickup_confirmed: true } : {}), ...extra,
    },
    headers: ip(),
  })
}
export async function placeOrder(request: APIRequestContext, items: Line[], route: 'own' | 'pickup') {
  const res = await postCheckout(request, items, route)
  expect(res.status(), await res.text()).toBe(200)
  return res.json() as Promise<{ order_id: string; status: string; payment_url?: string }>
}

/** What P24 answers about an attempt from now on: the money is there, or P24 cannot say. */
export async function p24Says(a: Attempt, lookup: 'paid' | 'unknown') {
  const q = new URLSearchParams({
    orderId: String(Math.floor(Math.random() * 8e8) + 1e8), amount: String(a.amount_grosz), currency: a.currency, verify: 'ok', lookup,
  })
  await rest(`order_payments?id=eq.${a.id}`, { method: 'PATCH', json: { p24_session_id: `${a.p24_session_id.split('#')[0]}#${q}` } })
}

export async function runOrdersSync(request: APIRequestContext) {
  const res = await request.post('/api/shop/orders/sync', { headers: { 'x-sync-secret': SYNC_SECRET } })
  expect(res.status(), await res.text()).toBe(200)
  return res.json()
}
export const mailCount = async (request: APIRequestContext, orderId: string, type: string): Promise<number> =>
  (await (await request.get(`/api/shop/dev/email-mock-counter?orderId=${orderId}&type=${type}`)).json()).count
export const blMock = async (request: APIRequestContext, orderId: string) =>
  (await request.get(`/api/shop/dev/bl-mock-counter?orderId=${orderId}`)).json()

/** The token from the shop's e-mail link. */
export function emailToken(orderId: string): string {
  const exp = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60
  const secret = 'fake-order-link-secret-for-playwright-only' // playwright.config.ts
  return `${exp}.${createHmac('sha256', secret).update(`order-status:v1:${orderId}:${exp}`).digest('hex')}`
}

export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
export const payButton = (page: Page) => page.getByRole('button', { name: 'Zapłać', exact: true })

/** Puts products into the saved cart once per tab, as the shop itself keeps them. */
export async function saveCart(page: Page, ids: number[]) {
  const products = await rest(`shop_products?id=in.(${ids.join(',')})&select=id,name,sku,ean,description,price,stock,category_id,images,features,weight,product_type,source_warehouse,is_active,age_min,requires_license,license_category,delivery_allowed,brand,pickup_only`)
  expect(products).toHaveLength(ids.length)
  await page.addInitScript(cart => {
    if (sessionStorage.getItem('ha317-cart')) return
    localStorage.setItem('hydra-cart', cart)
    sessionStorage.setItem('ha317-cart', '1')
  }, JSON.stringify(products.map((product: unknown) => ({ product, quantity: 1 }))))
}
/** Cookie answer and no loading screen, without changing innerWidth. */
export async function quiet(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }))
  })
}
export const savedCart = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('hydra-cart') ?? '[]').length)

/** Shop page, then the checkout. Waits for the cart to load first: it is written back empty for a moment. */
export async function openCheckout(page: Page, products: number) {
  await page.goto('/sklep')
  await expect(page.getByRole('button', { name: `KOSZYK ${products}` })).toBeVisible({ timeout: 30_000 })
  await page.goto('/sklep/zamowienie')
}

/** A fresh signed-in account that owns the order (the seed accounts stay as their own tests expect). */
export async function accountOwning(page: Page, baseURL: string, orderId: string) {
  const email = uniqueEmail('ha317')
  await signUpConfirmed(page, baseURL, email, 'Konto-Haslo-317')
  // The id from the browser's own session cookie (split into parts by @supabase/ssr).
  const parts = (await page.context().cookies()).filter(c => /^sb-.*-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name)).map(c => c.value).join('')
  const session = JSON.parse(Buffer.from(parts.replace(/^base64-/, ''), 'base64url').toString('utf8'))
  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { user_id: session.user.id } })
}

/** Fills the checkout form for whatever fields it shows, up to the submit button. */
export async function fillCheckout(page: Page) {
  const form = page.locator('#checkout-form')
  await form.getByLabel(/Imię/).fill('Test')
  await form.getByLabel(/Nazwisko/).fill('Tester')
  await form.getByLabel(/Email/).fill('test@example.com')
  for (const [label, value] of [[/Telefon/, '123456789'], [/Ulica/, 'Testowa 1'], [/Miasto/, 'Kraków'], [/Kod/, '30-001']] as const) {
    const field = form.getByLabel(label)
    if (await field.count()) await field.first().fill(value)
  }
  const dhl = page.getByTestId('shipping-method-dhl')
  if (await dhl.count()) await dhl.click()
  const pickup = page.getByTestId('pickup-confirmation')
  if (await pickup.count()) await pickup.getByRole('checkbox').check()
  await page.getByTestId('terms-acceptance').getByRole('checkbox').check()
}

/** Desktop + 390 px, with the element in view and the animations settled. */
export async function shots(page: Page, name: string, testIdOrText?: import('@playwright/test').Locator) {
  const size = page.viewportSize()
  for (const [suffix, width, height] of [['desktop', 1280, 900], ['390', 390, 844]] as const) {
    await page.setViewportSize({ width, height })
    if (testIdOrText) await testIdOrText.first().scrollIntoViewIfNeeded()
    await page.waitForTimeout(2_000)
    await page.screenshot({ path: `${SHOTS}/${name}-${suffix}.png` })
  }
  if (size) await page.setViewportSize(size)
}

/** A throw-away product; the listing is searched by its unique name. */
export async function makeProduct(id: number, over: Record<string, unknown> = {}) {
  const name = `HA317 ${id} ${Math.random().toString(36).slice(2, 8)}`
  await removeProducts([id])
  await rest('shop_products', {
    method: 'POST',
    json: {
      id, name, sku: `HA317-${id}`, inventory_id: 35743, price: 50, tax_rate: 23, stock: 1, category_id: 1002,
      product_type: 'standard', is_active: true, source_warehouse: 'own', age_min: 0, requires_license: false,
      delivery_allowed: true, brand: 'Test', synced_at: new Date().toISOString(), ...over,
    },
  })
  return { id, name }
}
export async function removeProducts(ids: number[]) {
  const items: { order_id: string }[] = await rest(`order_items?product_id=in.(${ids.join(',')})&select=order_id`)
  const orders = [...new Set(items.map(i => i.order_id))]
  if (orders.length) {
    for (const t of ['order_payments', 'order_items']) await rest(`${t}?order_id=in.(${orders.join(',')})`, { method: 'DELETE' })
    await rest(`orders?id=in.(${orders.join(',')})`, { method: 'DELETE' })
  }
  await rest(`shop_products?id=in.(${ids.join(',')})`, { method: 'DELETE' })
}
