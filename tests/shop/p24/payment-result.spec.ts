/**
 * Order page after the return from P24 (HA-3.05).
 *
 * Three separate states of one page, decided by the server (order status + payment attempts),
 * never by the URL:
 *   paid     → „Płatność potwierdzona”, no pay button
 *   checking → „Sprawdzamy płatność…”, refreshes itself, no pay button
 *   unpaid   → „Płatność nie doszła do skutku…” + „Zapłać ponownie”
 *
 * RED on the page before HA-3.05: every order showed „Zamówienie złożone” and never refreshed.
 *
 * Requires: local Supabase stack, P24_MODE=mock (see p24.spec.ts).
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { createHash } from 'crypto'
import { dismissCookies } from '../fixtures'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const P24_CRC = process.env.P24_CRC_KEY ?? 'mock-crc-key-dev'
const serviceHeaders = {
  apikey: SERVICE_ROLE_KEY,
  Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
}

const PAID = 'Płatność potwierdzona'
const PLACED = 'Zamówienie złożone'
const CHECKING = 'Sprawdzamy płatność…'
const WAITING = 'Czekamy na potwierdzenie z banku.'
const FAILED = 'Płatność nie doszła do skutku.'

interface Attempt { id: string; p24_session_id: string; amount_grosz: number; currency: string; status: string }

async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: serviceHeaders })
  expect(res.ok, `${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status}`).toBe(true)
  return res
}

async function attemptsOf(orderId: string): Promise<Attempt[]> {
  return (await rest(`order_payments?order_id=eq.${orderId}&select=id,p24_session_id,amount_grosz,currency,status&order=created_at.asc`)).json()
}

async function patchAttempt(id: string, data: Record<string, unknown>) {
  await rest(`order_payments?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

// Random, not a counter: a failed test restarts the worker, and a counter would then reuse
// addresses and run into the per-IP checkout limit (429).
const octet = () => Math.floor(Math.random() * 254) + 1
async function checkout(request: APIRequestContext): Promise<string> {
  const { products } = await (await request.get('/api/shop/products?in_stock=true')).json()
  const product = (products as { id: number; product_type: string }[]).find(p => p.product_type === 'standard')
  if (!product) throw new Error('No in-stock standard product in seed')
  const res = await request.post('/api/shop/checkout', {
    data: {
      items: [{ product_id: product.id, quantity: 1 }],
      terms_accepted: true,
      shipping: {
        firstName: 'Test', lastName: 'Tester', email: 'test@example.com', phone: '123456789',
        street: 'Testowa 1', city: 'Kraków', zip: '30-001',
      },
      idempotency_key: crypto.randomUUID(),
      fulfillment_route: 'own',
      shipping_method: 'dhl',
    },
    headers: { 'x-forwarded-for': `10.35.${octet()}.${octet()}` },
  })
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).order_id
}

/** Correctly signed P24 notification — the only thing that may mark an order paid. */
async function notify(request: APIRequestContext, a: Attempt) {
  const body = {
    merchantId: 999999, posId: 999999, sessionId: a.p24_session_id,
    amount: a.amount_grosz, originAmount: a.amount_grosz, currency: a.currency,
    orderId: Math.floor(Math.random() * 8e8) + 1e8, methodId: 25, statement: 'late',
  }
  const sign = createHash('sha384').update(JSON.stringify({ ...body, crc: P24_CRC }), 'utf8').digest('hex')
  const res = await request.post('/api/shop/payments/p24/notify', { data: { ...body, sign } })
  expect(res.status(), await res.text()).toBe(200)
}

/** Records every <h1> the page ever rendered, so a text shown only for a moment is caught too. */
async function recordHeadings(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { __h1: string[] }).__h1 = seen
    const scan = () => document.querySelectorAll('h1').forEach(h => {
      const t = h.textContent ?? ''
      if (!seen.includes(t)) seen.push(t)
    })
    new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true })
  })
}
const headings = (page: Page) => page.evaluate(() => (window as unknown as { __h1: string[] }).__h1)

const payButton = (page: Page) => page.getByRole('button', { name: /zapłać/i })

test.describe('order page — payment result', () => {
  test('RED PROOF: unpaid order never shows a confirmation, also with ?status=success', async ({ page }) => {
    await recordHeadings(page)
    const orderId = await checkout(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}?status=success&payment_state=paid`)

    await expect(page.getByRole('heading', { level: 1, name: FAILED })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Zamówienie czeka na opłacenie.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Zapłać ponownie' })).toBeVisible()

    const seen = await headings(page)
    expect(seen).not.toContain(PAID)
    expect(seen).not.toContain(PLACED)
  })

  test('paid order: confirmation, number, products, amount, delivery, no pay button', async ({ page }) => {
    const orderId = await checkout(page.request)
    await notify(page.request, (await attemptsOf(orderId))[0])
    await page.goto(`/sklep/zamowienie/${orderId}`)

    await expect(page.getByRole('heading', { level: 1, name: PAID })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(orderId.slice(0, 8).toUpperCase())).toBeVisible()
    await expect(page.getByTestId('confirmation-delivery')).toBeVisible()
    await expect(page.getByTestId('confirmation-total')).toBeVisible()
    await expect(page.getByText(PLACED)).toHaveCount(0)
    await expect(payButton(page)).toHaveCount(0)
  })

  test('late notification: checking → paid without a manual reload', async ({ page }) => {
    const orderId = await checkout(page.request)
    const [attempt] = await attemptsOf(orderId)
    // A notification has arrived and is being verified: the customer paid, we have not confirmed yet.
    await patchAttempt(attempt.id, { status: 'claiming', claimed_at: new Date().toISOString() })

    await page.goto(`/sklep/zamowienie/${orderId}`)
    await expect(page.getByRole('heading', { level: 1, name: CHECKING })).toBeVisible({ timeout: 20_000 })
    await page.evaluate(() => { (window as unknown as { __sameDocument: boolean }).__sameDocument = true })
    // Longer than the two reads after which an unpaid order gives up: still checking, still no button.
    await page.waitForTimeout(8_000)
    await expect(page.getByRole('heading', { level: 1, name: CHECKING })).toBeVisible()
    await expect(payButton(page)).toHaveCount(0)

    await patchAttempt(attempt.id, { status: 'registered', claimed_at: null })
    await notify(page.request, attempt)

    await expect(page.getByRole('heading', { level: 1, name: PAID })).toBeVisible({ timeout: 20_000 })
    await expect(payButton(page)).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true)
  })

  test('confirmation takes longer → „Czekamy na potwierdzenie z banku”, no pay button', async ({ page }) => {
    test.setTimeout(90_000)
    const orderId = await checkout(page.request)
    const [attempt] = await attemptsOf(orderId)
    await patchAttempt(attempt.id, { status: 'claiming', claimed_at: new Date().toISOString() })

    await page.goto(`/sklep/zamowienie/${orderId}`)
    await expect(page.getByRole('heading', { level: 1, name: CHECKING })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('heading', { level: 1, name: WAITING })).toBeVisible({ timeout: 45_000 })
    await expect(page.getByText('Wyślemy je mailem.')).toBeVisible()
    await expect(payButton(page)).toHaveCount(0)
  })

  test('„Zapłać ponownie” opens the payment page with a new attempt', async ({ page }) => {
    await dismissCookies(page) // the first-visit cookie banner covers the button
    const orderId = await checkout(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}`)
    await page.getByRole('button', { name: 'Zapłać ponownie' }).click({ timeout: 20_000 })
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    expect((await attemptsOf(orderId)).length).toBe(2)
  })

  for (const status of ['shipped', 'delivered', 'cancelled']) {
    test(`${status} order keeps its previous display`, async ({ page }) => {
      const orderId = await checkout(page.request)
      await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      await page.goto(`/sklep/zamowienie/${orderId}`)
      await expect(page.getByRole('heading', { level: 1, name: PLACED })).toBeVisible({ timeout: 20_000 })
      await expect(payButton(page)).toHaveCount(0)
    })
  }
})

test.describe('GET /api/shop/orders/[id] — payment_state', () => {
  test('owner gets the state only, no payment internals; a stranger gets 401', async ({ page, playwright, baseURL }) => {
    const orderId = await checkout(page.request)
    const [attempt] = await attemptsOf(orderId)

    const res = await page.request.get(`/api/shop/orders/${orderId}?payment_state=paid`)
    expect(res.status()).toBe(200)
    const text = await res.text()
    expect(JSON.parse(text).payment_state).toBe('unpaid')
    expect(text).not.toContain(attempt.p24_session_id)
    expect(text).not.toContain(attempt.id)

    const stranger = await playwright.request.newContext({ baseURL })
    const denied = await stranger.get(`/api/shop/orders/${orderId}`)
    expect(denied.status()).toBe(401)
    expect(await denied.text()).not.toContain('payment_state')
    await stranger.dispose()
  })
})
