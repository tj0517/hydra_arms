/**
 * Early confirmation (HA-3.05): P24 says the payment was made, but no notification has been
 * processed about 5 seconds later → the server confirms the order itself, through the same
 * claim → amount and currency check → P24 verify → markOrderPaid path as the notification.
 *
 * RED without the fallback: the order waits for the notification (3 minutes in tj's preview).
 *
 * P24 runs in mock mode; what its lookup and verify answer is set per attempt through
 * p24_session_id (src/lib/p24/mockSession.ts).
 *
 * Requires: local Supabase stack, P24_MODE=mock, BASELINKER_MOCK=true, RESEND_MOCK=true.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import { createHash } from 'crypto'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321'
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const P24_CRC = process.env.P24_CRC_KEY ?? 'mock-crc-key-dev'

/** Longer than the 5 s wait plus the work after it: by now the fallback has run, if it was going to. */
const FALLBACK_DONE_MS = 9_000

interface Attempt {
  id: string; p24_session_id: string; amount_grosz: number; currency: string
  status: string; p24_order_id: number | null; claimed_at: string | null
}

async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  })
  expect(res.ok, `${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status}`).toBe(true)
  return res
}
const attemptOf = async (orderId: string): Promise<Attempt> =>
  (await (await rest(`order_payments?order_id=eq.${orderId}&select=*&order=created_at.asc`)).json())[0]
const orderStatus = async (orderId: string): Promise<string> =>
  (await (await rest(`orders?id=eq.${orderId}&select=status`)).json())[0].status
const patchAttempt = (id: string, data: Record<string, unknown>) =>
  rest(`order_payments?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(data) })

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
    headers: { 'x-forwarded-for': `10.36.${octet()}.${octet()}` },
  })
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).order_id
}

const p24Id = () => Math.floor(Math.random() * 8e8) + 1e8

/** New order whose payment P24 reports as made, with no notification sent. */
async function paidAtP24(request: APIRequestContext, over: { amount?: number; currency?: string; verify?: string } = {}) {
  const orderId = await checkout(request)
  const a = await attemptOf(orderId)
  const p24OrderId = p24Id()
  const scenario = new URLSearchParams({
    orderId: String(p24OrderId), amount: String(over.amount ?? a.amount_grosz),
    currency: over.currency ?? a.currency, verify: over.verify ?? 'ok',
  })
  await patchAttempt(a.id, { p24_session_id: `${a.p24_session_id}#${scenario}` })
  return { orderId, p24OrderId, plainSessionId: a.p24_session_id, attempt: await attemptOf(orderId) }
}

/** What the open order page does; the first call is the moment the server first sees the payment. */
async function readOrder(request: APIRequestContext, orderId: string): Promise<string> {
  const res = await request.get(`/api/shop/orders/${orderId}`)
  expect(res.status()).toBe(200)
  return (await res.json()).payment_state
}

/** Correctly signed P24 notification. */
async function notify(request: APIRequestContext, a: Attempt, p24OrderId = p24Id()): Promise<number> {
  const body = {
    merchantId: 999999, posId: 999999, sessionId: a.p24_session_id,
    amount: a.amount_grosz, originAmount: a.amount_grosz, currency: a.currency,
    orderId: p24OrderId, methodId: 25, statement: 'mock',
  }
  const sign = createHash('sha384').update(JSON.stringify({ ...body, crc: P24_CRC }), 'utf8').digest('hex')
  return (await request.post('/api/shop/payments/p24/notify', { data: { ...body, sign } })).status()
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const waitForStatus = (orderId: string, status: string) =>
  expect.poll(async () => (await attemptOf(orderId)).status, { timeout: 20_000, intervals: [150] }).toBe(status)

async function expectPaidOnce(request: APIRequestContext, orderId: string) {
  await expect.poll(() => orderStatus(orderId), { timeout: 20_000 }).toBe('paid')
  const mail = async () => (await (await request.get(`/api/shop/dev/email-mock-counter?orderId=${orderId}&type=payment_received`)).json()).count
  const bl = async () => (await (await request.get(`/api/shop/dev/bl-mock-counter?orderId=${orderId}`)).json()).count
  await expect.poll(mail, { timeout: 10_000 }).toBe(1)
  await expect.poll(bl, { timeout: 10_000 }).toBe(1)
  await wait(1_500) // a second one would show up by now
  expect(await mail()).toBe(1)
  expect(await bl()).toBe(1)
  expect((await attemptOf(orderId)).status).toBe('verified')
}

async function expectNotPaid(request: APIRequestContext, orderId: string) {
  expect(await orderStatus(orderId)).toBe('pending_payment')
  expect((await attemptOf(orderId)).status).toBe('registered') // claim released, or never taken
  expect(await readOrder(request, orderId)).toBe('checking')   // no second payment offered
}

test.describe('early confirmation — no notification', () => {
  test('RED PROOF: no notification → the page goes checking → paid by itself', async ({ page }) => {
    const { orderId, p24OrderId } = await paidAtP24(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Sprawdzamy płatność…' })).toBeVisible({ timeout: 20_000 })
    // The notification gets its chance first: the lookup alone does not confirm anything.
    expect(await orderStatus(orderId)).toBe('pending_payment')

    await expect(page.getByRole('heading', { level: 1, name: 'Płatność potwierdzona' })).toBeVisible({ timeout: 25_000 })
    await expectPaidOnce(page.request, orderId)
    expect((await attemptOf(orderId)).p24_order_id).toBe(p24OrderId)
  })

  test('RED PROOF: one read is enough, also when the customer closes the page', async ({ request }) => {
    const { orderId } = await paidAtP24(request)
    expect(await readOrder(request, orderId)).toBe('checking')
    await expectPaidOnce(request, orderId)
  })

  test('RED PROOF: verified attempt whose order was not updated → paid', async ({ request }) => {
    // After a successful verify P24 sends no more notifications, so nothing else would finish it.
    const orderId = await checkout(request)
    await patchAttempt((await attemptOf(orderId)).id, { status: 'verified', p24_order_id: p24Id() })
    expect(await readOrder(request, orderId)).toBe('checking')
    await expectPaidOnce(request, orderId)
  })

  test('a stranger cannot start it', async ({ request, playwright, baseURL }) => {
    const { orderId } = await paidAtP24(request)
    const stranger = await playwright.request.newContext({ baseURL })
    expect((await stranger.get(`/api/shop/orders/${orderId}`)).status()).toBe(401)
    await wait(FALLBACK_DONE_MS)
    expect(await orderStatus(orderId)).toBe('pending_payment')
    expect((await attemptOf(orderId)).claimed_at).toBeNull()
    await stranger.dispose()
  })
})

test.describe('early confirmation — together with the notification', () => {
  test('RED PROOF: notification after it → 200, no second e-mail or BaseLinker order', async ({ request }) => {
    const { orderId, attempt, p24OrderId } = await paidAtP24(request)
    await readOrder(request, orderId)
    await expectPaidOnce(request, orderId)

    expect(await notify(request, attempt, p24OrderId)).toBe(200)
    expect(await notify(request, attempt, p24OrderId)).toBe(200)
    await expectPaidOnce(request, orderId)
  })

  test('notification first → it wins, the fallback does nothing', async ({ request }) => {
    const { orderId, attempt, p24OrderId } = await paidAtP24(request)
    await readOrder(request, orderId)
    const fromNotification = p24OrderId + 1
    expect(await notify(request, attempt, fromNotification)).toBe(200)
    await wait(FALLBACK_DONE_MS)
    await expectPaidOnce(request, orderId)
    expect((await attemptOf(orderId)).p24_order_id).toBe(fromNotification)
  })

  test('RED PROOF: notification while the fallback is verifying → 503, retry → 200, verified once', async ({ request }) => {
    const { orderId, attempt, p24OrderId } = await paidAtP24(request, { verify: 'slow' })
    await readOrder(request, orderId)
    await waitForStatus(orderId, 'claiming')
    expect(await notify(request, attempt, p24OrderId + 1)).toBe(503) // P24 sends it again later
    await waitForStatus(orderId, 'verified')
    expect(await notify(request, attempt, p24OrderId + 1)).toBe(200)
    await expectPaidOnce(request, orderId)
    expect((await attemptOf(orderId)).p24_order_id).toBe(p24OrderId)
  })

  test('fallback due while the notification is verifying → verified once, by the notification', async ({ request }) => {
    const { orderId, attempt, p24OrderId } = await paidAtP24(request, { verify: 'slow' })
    await readOrder(request, orderId)
    await wait(4_000) // the 2 s verify now spans the moment the fallback is due
    expect(await notify(request, attempt, p24OrderId + 1)).toBe(200)
    await wait(3_000)
    await expectPaidOnce(request, orderId)
    expect((await attemptOf(orderId)).p24_order_id).toBe(p24OrderId + 1)
  })

  test('both at the same moment, 3 orders → each verified once', async ({ request }) => {
    // One after another: parallel checkouts in one session overwrite each other's order cookie.
    const orders = [await paidAtP24(request), await paidAtP24(request), await paidAtP24(request)]
    await Promise.all(orders.map(async ({ orderId, attempt }, i) => {
      await readOrder(request, orderId)
      await wait(4_950 + i * 50)
      const status = await notify(request, attempt)
      expect([200, 503]).toContain(status)
      if (status === 503) {
        await waitForStatus(orderId, 'verified')
        expect(await notify(request, attempt)).toBe(200)
      }
      await expectPaidOnce(request, orderId)
    }))
  })
})

test.describe('early confirmation — must not confirm', () => {
  for (const [name, over] of [['amount', { amount: 1 }], ['currency', { currency: 'EUR' }]] as const) {
    test(`wrong ${name} from P24 → not paid, verify never called; a later notification works`, async ({ request }) => {
      const { orderId, attempt } = await paidAtP24(request, over)
      await readOrder(request, orderId)
      await wait(FALLBACK_DONE_MS)
      await expectNotPaid(request, orderId)
      expect((await attemptOf(orderId)).claimed_at).toBeNull()

      expect(await notify(request, attempt)).toBe(200)
      await expectPaidOnce(request, orderId)
    })
  }

  for (const verify of ['refuse', 'timeout']) {
    test(`RED PROOF: verify ${verify} → tried once, claim released, not paid; a later notification works`, async ({ request }) => {
      test.setTimeout(60_000)
      const { orderId, attempt, plainSessionId } = await paidAtP24(request, { verify })
      await readOrder(request, orderId)
      await expect.poll(async () => (await attemptOf(orderId)).claimed_at, { timeout: 20_000 }).not.toBeNull()
      await waitForStatus(orderId, 'registered')
      const firstTry = (await attemptOf(orderId)).claimed_at
      await expectNotPaid(request, orderId)

      // The page keeps asking; that must not turn into a verify call every few seconds.
      for (let i = 0; i < 3; i++) { await readOrder(request, orderId); await wait(3_000) }
      await wait(3_000)
      expect((await attemptOf(orderId)).claimed_at).toBe(firstTry)
      await expectNotPaid(request, orderId)

      await patchAttempt(attempt.id, { p24_session_id: plainSessionId }) // P24 accepts from now on
      expect(await notify(request, { ...attempt, p24_session_id: plainSessionId })).toBe(200)
      await expectPaidOnce(request, orderId)
    })
  }
})
