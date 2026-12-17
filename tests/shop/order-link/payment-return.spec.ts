/**
 * Paying on another device (HA-3.05, tj 2026-12-17): the P24 return URL carries the signed order
 * token (HA-2.19), so e.g. the link in P24's e-mail leads to the order, without personal data.
 *
 * RED before: the return URL had no token, the order API knew only the order session, and
 * „Zapłać ponownie” needed the e-mail from the browser and checked no access at all.
 *
 * Tokens are signed here with the fake test secret (independent re-implementation of the format).
 * Requires: local Supabase stack, P24_MODE=mock.
 */
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { dismissCookies } from '../fixtures'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const P24_CRC = process.env.P24_CRC_KEY ?? 'mock-crc-key-dev'
const SECRET = process.env.ORDER_LINK_SECRET ?? ''
const DAY = 24 * 60 * 60
const TOKEN_HEADER = 'x-order-token'

// Values that must never reach a browser that has only the token.
const PII = {
  firstName: 'Zenobiusz', lastName: 'Kowalczykowski', email: 'zenobiusz.kowalczykowski@example.com',
  phone: '600700812', street: 'Ulica Sekretna 77', city: 'Miastowo', zip: '31-999',
}
const LOCKER = {
  delivery_point_id: 'TST77X', delivery_point_name: 'Paczkomat Tajny', delivery_point_address: 'Skryta 5',
  delivery_point_postcode: '44-888', delivery_point_city: 'Ukrytowo',
}
const SECRET_VALUES = [...Object.values(PII), ...Object.values(LOCKER)]

const nowSec = () => Math.floor(Date.now() / 1000)
const sign = (orderId: string, exp: number) =>
  `${exp}.${createHmac('sha256', SECRET).update(`order-status:v1:${orderId}:${exp}`).digest('hex')}`
const validToken = (orderId: string) => sign(orderId, nowSec() + 30 * DAY)

async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  })
  expect(res.ok, `${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status}`).toBe(true)
  return res
}
const attemptsOf = async (orderId: string): Promise<{ p24_session_id: string; amount_grosz: number; currency: string }[]> =>
  (await rest(`order_payments?order_id=eq.${orderId}&select=p24_session_id,amount_grosz,currency&order=created_at.asc`)).json()

const octet = () => Math.floor(Math.random() * 254) + 1
async function checkout(request: APIRequestContext): Promise<{ orderId: string; paymentUrl: URL }> {
  const { products } = await (await request.get('/api/shop/products?in_stock=true')).json()
  const product = (products as { id: number; product_type: string }[]).find(p => p.product_type === 'standard')
  if (!product) throw new Error('No in-stock standard product in seed')
  const res = await request.post('/api/shop/checkout', {
    data: {
      items: [{ product_id: product.id, quantity: 1 }],
      terms_accepted: true,
      shipping: PII,
      idempotency_key: crypto.randomUUID(),
      fulfillment_route: 'own',
      shipping_method: 'dhl',
    },
    headers: { 'x-forwarded-for': `10.37.${octet()}.${octet()}` },
  })
  expect(res.status(), await res.text()).toBe(200)
  const json = await res.json()
  return { orderId: json.order_id, paymentUrl: new URL(json.payment_url) }
}

async function pay(request: APIRequestContext, orderId: string) {
  const a = (await attemptsOf(orderId)).at(-1)!
  const body = {
    merchantId: 999999, posId: 999999, sessionId: a.p24_session_id,
    amount: a.amount_grosz, originAmount: a.amount_grosz, currency: a.currency,
    orderId: Math.floor(Math.random() * 8e8) + 1e8, methodId: 25, statement: 'other device',
  }
  const signature = createHash('sha384').update(JSON.stringify({ ...body, crc: P24_CRC }), 'utf8').digest('hex')
  expect((await request.post('/api/shop/payments/p24/notify', { data: { ...body, sign: signature } })).status()).toBe(200)
}

/** Paid order with a parcel locker, so the locker data is there to leak. */
async function paidOrder(request: APIRequestContext) {
  const { orderId } = await checkout(request)
  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', body: JSON.stringify(LOCKER) })
  await pay(request, orderId)
  return orderId
}

function expectNoPii(text: string) {
  for (const value of SECRET_VALUES) expect(text).not.toContain(value)
  expect(text).not.toMatch(/shipping_address|delivery_point|session_id|user_id/)
}

/** A device that never saw the shop: no cookies, no storage. Records every API answer it gets. */
async function otherDevice(browser: Browser, baseURL: string | undefined): Promise<{ page: Page; apiBodies: string[] }> {
  const page = await (await browser.newContext({ baseURL })).newPage()
  await dismissCookies(page)
  const apiBodies: string[] = []
  page.on('response', async res => {
    if (res.url().includes('/api/shop/')) apiBodies.push(await res.text().catch(() => ''))
  })
  return { page, apiBodies }
}

const isPlainApi = (playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } }, baseURL?: string) =>
  playwright.request.newContext({ baseURL })

test.describe('order API with the token only', () => {
  test('RED PROOF: paid order → payment state, products and delivery cost; nothing personal', async ({ request, playwright, baseURL }) => {
    const orderId = await paidOrder(request)
    const stranger = await isPlainApi(playwright, baseURL)
    const res = await stranger.get(`/api/shop/orders/${orderId}`, { headers: { [TOKEN_HEADER]: validToken(orderId) } })
    expect(res.status()).toBe(200)
    expect(res.headers()['cache-control']).toContain('no-store')
    const text = await res.text()
    expectNoPii(text)
    const order = JSON.parse(text)
    expect(Object.keys(order).sort()).toEqual(
      ['fulfillment_route', 'id', 'items', 'payment_state', 'shipping_cost', 'shipping_method', 'status', 'total'])
    expect(order).toMatchObject({ id: orderId, status: 'paid', payment_state: 'paid', shipping_method: 'dhl' })
    for (const item of order.items) {
      expect(Object.keys(item).sort()).toEqual(['product_snapshot', 'quantity', 'unit_price'])
      expect(Object.keys(item.product_snapshot).sort()).toEqual(['images', 'name'])
    }
    await stranger.dispose()
  })

  test('foreign, expired, forged or missing token → refused as without one, also for „Zapłać ponownie”', async ({ request, playwright, baseURL }) => {
    const { orderId: a } = await checkout(request)
    const { orderId: b } = await checkout(request)
    const stranger = await isPlainApi(playwright, baseURL)
    const good = validToken(b)
    const refused: [string, string | null][] = [
      ['token of order A on order B', validToken(a)],
      ['expired', sign(b, nowSec() - 60)],
      ['forged signature', good.slice(0, -1) + (good.endsWith('0') ? '1' : '0')],
      ['expiry extended', `${nowSec() + 90 * DAY}.${sign(b, nowSec() - 60).split('.')[1]}`],
      ['malformed', 'garbage'],
      ['none', null],
    ]
    for (const [name, token] of refused) {
      const headers: Record<string, string> = token === null ? {} : { [TOKEN_HEADER]: token }
      const read = await stranger.get(`/api/shop/orders/${b}`, { headers })
      expect(read.status(), `read: ${name}`).toBe(401)
      const text = await read.text()
      expectNoPii(text)
      expect(text, name).not.toContain(b)
      const retry = await stranger.post('/api/shop/payments/p24/register', { headers, data: { orderId: b, email: 'x@example.com' } })
      expect(retry.status(), `register: ${name}`).toBe(401)
    }
    expect(await attemptsOf(b)).toHaveLength(1) // only the one from checkout
    // Control: B's own token works, so the refusals are about the token, not the order.
    expect((await stranger.get(`/api/shop/orders/${b}`, { headers: { [TOKEN_HEADER]: good } })).status()).toBe(200)
    await stranger.dispose()
  })

  test('the order session still gets the full order', async ({ request }) => {
    const { orderId } = await checkout(request)
    for (const headers of [{}, { [TOKEN_HEADER]: validToken(orderId) }] as Record<string, string>[]) {
      const order = await (await request.get(`/api/shop/orders/${orderId}`, { headers })).json()
      expect(order.shipping_address.lastName).toBe(PII.lastName)
    }
  })
})

test.describe('return URL', () => {
  test('RED PROOF: first payment and „Zapłać ponownie” both come back with a valid token', async ({ request }) => {
    const { orderId, paymentUrl } = await checkout(request)
    const retry = await request.post('/api/shop/payments/p24/register', { data: { orderId } }) // no e-mail sent
    expect(retry.status(), await retry.text()).toBe(200)
    for (const url of [paymentUrl, new URL((await retry.json()).payment_url)]) {
      const token = url.searchParams.get('t') ?? ''
      const exp = Number(token.split('.')[0])
      expect(token).toBe(sign(orderId, exp))
      expect(Math.abs(exp - (nowSec() + 30 * DAY))).toBeLessThan(120)
    }
  })

  test('RED PROOF: ORDER_LINK_SECRET missing → payment still registers, return URL without a token', async ({ request }) => {
    test.setTimeout(60_000)
    const { orderId } = await checkout(request)
    const register = (secret: string, base: string) => {
      const run = spawnSync(
        process.execPath,
        ['--conditions=react-server', '--import', 'tsx', 'tests/shop/order-link/register-in-process.ts', orderId, base],
        { env: { ...process.env, ORDER_LINK_SECRET: secret, SHOP_MODE: '', P24_MODE: 'mock' }, encoding: 'utf8', timeout: 25_000 },
      )
      expect(run.status, run.stderr).toBe(0)
      return new URL(JSON.parse(run.stdout.trim().split('\n').at(-1)!).paymentUrl).searchParams
    }
    expect(register('', 'http://localhost:3001').has('t')).toBe(false)
    expect(await attemptsOf(orderId)).toHaveLength(2)
    // Control: same process, with the secret.
    expect(register(SECRET, 'http://localhost:3001').get('t')).toMatch(/^\d+\.[0-9a-f]{64}$/)
    // P24 accepts at most 250 characters: a domain too long for the token loses the token, not the payment.
    expect(register(SECRET, `http://localhost/${'x'.repeat(150)}`).has('t')).toBe(false)
    expect(await attemptsOf(orderId)).toHaveLength(4)
  })
})

test.describe('order page on another device', () => {
  test('RED PROOF: paid → „Płatność potwierdzona”, products, amount, delivery; nothing personal', async ({ request, browser, baseURL }) => {
    const orderId = await paidOrder(request)
    const { page, apiBodies } = await otherDevice(browser, baseURL)
    await page.goto(`/sklep/zamowienie/${orderId}?t=${validToken(orderId)}`)

    await expect(page.getByRole('heading', { level: 1, name: 'Płatność potwierdzona' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(orderId.slice(0, 8).toUpperCase())).toBeVisible()
    await expect(page.getByTestId('confirmation-total')).toBeVisible()
    await expect(page.getByTestId('confirmation-delivery')).toContainText('DHL')
    await expect(page.getByTestId('confirmation-locker')).toHaveCount(0)
    await expect(page.getByText('Adres dostawy')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /zapłać/i })).toHaveCount(0)
    expectNoPii(await page.content())
    expect(apiBodies.length).toBeGreaterThan(0)
    for (const body of apiBodies) expectNoPii(body)

    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    await page.context().close()
  })

  test('RED PROOF: unpaid → „Zapłać ponownie” → paid, and back on the order with the token', async ({ request, browser, baseURL }) => {
    test.setTimeout(90_000)
    const { orderId } = await checkout(request)
    const { page, apiBodies } = await otherDevice(browser, baseURL)
    await page.goto(`/sklep/zamowienie/${orderId}?t=${validToken(orderId)}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Płatność nie doszła do skutku.' })).toBeVisible({ timeout: 20_000 })

    const sent = page.waitForRequest(r => r.url().endsWith('/api/shop/payments/p24/register'))
    await page.getByRole('button', { name: 'Zapłać ponownie' }).click()
    expect(JSON.parse((await sent).postData() ?? '{}')).toEqual({ orderId }) // the e-mail stays on the server
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    expect(await attemptsOf(orderId)).toHaveLength(2)

    await page.getByRole('button', { name: /zapłać/i }).click()
    await page.waitForURL(/\/sklep\/zamowienie\/[^?]+\?t=/, { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Płatność potwierdzona' })).toBeVisible({ timeout: 20_000 })
    for (const body of apiBodies) expectNoPii(body)
    await page.context().close()
  })

  test('expired or foreign token → „Nie znaleziono zamówienia”, no order data', async ({ request, browser, baseURL }) => {
    const { orderId: a } = await checkout(request)
    const { orderId: b } = await checkout(request)
    for (const token of [sign(b, nowSec() - 60), validToken(a)]) {
      const { page } = await otherDevice(browser, baseURL)
      await page.goto(`/sklep/zamowienie/${b}?t=${token}`)
      await expect(page.getByText('Nie znaleziono zamówienia')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('confirmation-total')).toHaveCount(0)
      await page.context().close()
    }
  })
})
