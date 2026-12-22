/**
 * HA-3.17 · licensed goods are a free reservation: no online payment, its own screen, e-mail, status
 * and BaseLinker entry, and the item is taken until the staff cancel.
 * Requires: local Supabase stack with migration 024, P24 and BaseLinker in mock mode.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import { spawnSync } from 'child_process'
import { readFileSync } from 'fs'
import {
  accountOwning, attemptsOf, blMock, emailToken, fillCheckout, heading, ip, mailCount, makeProduct, openCheckout, orderOf, payButton, placeOrder, postCheckout,
  quiet, removeProducts, RESERVED, rest, runOrdersSync, savedCart, saveCart, shots, UNPAID,
} from './helpers'

const LICENSED = 399201 // requires_license, plenty in stock
const PLAIN = 399202    // ordinary, shippable
const ADULT = 399203    // 18+, no licence
const LAST = 399204     // requires_license, one piece
const RACE = 399205     // requires_license, one piece
const ALL = [LICENSED, PLAIN, ADULT, LAST, RACE]
let last: { id: number; name: string }

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await makeProduct(LICENSED, { stock: 50, requires_license: true })
  await makeProduct(PLAIN, { stock: 50 })
  await makeProduct(ADULT, { stock: 50, age_min: 18 })
  last = await makeProduct(LAST, { requires_license: true })
  await makeProduct(RACE, { requires_license: true })
})
test.afterAll(async () => { await removeProducts(ALL) })
test.beforeEach(async ({ page }) => { await quiet(page) })

const one = (id: number) => [{ product_id: id, quantity: 1 }]
const reserve = async (request: APIRequestContext, id = LICENSED) => (await placeOrder(request, one(id), 'pickup')).order_id
const setBlStatus = async (request: APIRequestContext, orderId: string, statusName: string) => {
  const { baselinker_order_id: blOrderId } = await orderOf(orderId)
  expect((await request.post('/api/shop/dev/bl-mock-counter', { data: { blOrderId, statusName } })).status()).toBe(200)
}

test('RED PROOF: licensed product through the checkout → „Zarezerwuj”, reservation screen, no payment, reservation e-mail', async ({ page }) => {
  test.setTimeout(90_000)
  await saveCart(page, [LICENSED])
  await page.setExtraHTTPHeaders(ip())
  await openCheckout(page, 1)
  await fillCheckout(page)
  const button = page.getByTestId('place-order')
  await expect(button).toHaveText('Zarezerwuj')
  await expect(page.getByTestId('checkout-payment-info')).toContainText('Umowa i zapłata w sklepie w Krakowie.')
  await expect(page.getByTestId('checkout-payment-info')).not.toContainText('Przelewy24')
  await shots(page, '05-checkout-reserve-button', button)
  await button.click()

  await page.waitForURL(/\/sklep\/zamowienie\/[0-9a-f-]{36}$/, { timeout: 45_000 })
  const orderId = page.url().split('/').at(-1)!
  await expect(heading(page, RESERVED)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: /zapłać/i })).toHaveCount(0)
  await expect(page.locator('main').getByText('Rezerwacja', { exact: true })).toBeVisible()
  expect(await savedCart(page)).toBe(0)
  await shots(page, '06-reservation', heading(page, RESERVED))

  const order = await orderOf(orderId)
  expect(order).toMatchObject({ status: 'reservation', is_reservation: true, fulfillment_route: 'pickup' })
  expect(await attemptsOf(orderId)).toHaveLength(0)
  console.log('SELECT:', JSON.stringify({ status: order.status, is_reservation: order.is_reservation, order_payments: 0 }))
  expect(await mailCount(page.request, orderId, 'reservation_received')).toBe(1)
  expect(await mailCount(page.request, orderId, 'order_received')).toBe(0)
  expect(await mailCount(page.request, orderId, 'payment_received')).toBe(0)

  await page.goBack() // not to a checkout with an empty cart
  await expect(page).toHaveURL(/\/sklep$/)
})

test('reservation e-mail: contract and payment in Kraków, bring the documents, nothing about waiting for a payment', async ({ page }) => {
  const orderId = await reserve(page.request)
  await page.setContent(readFileSync(`test-results/mock-emails/${orderId}-reservation_received.html`, 'utf8'))
  await expect(page.locator('h1')).toHaveText('Rezerwacja przyjęta')
  const text = await page.locator('body').innerText()
  expect(text).toContain('Umowę zawrzesz i zapłacisz w naszym sklepie w Krakowie. Zabierz ze sobą dokumenty uprawniające do zakupu.')
  expect(text).not.toMatch(/czeka na płatność|gdy dotrze płatność|opłac/i)
  await shots(page, '13-reservation-email')
})

test('RED PROOF: split cart → one order to pay, one reservation, both results visible', async ({ page }) => {
  test.setTimeout(90_000)
  await saveCart(page, [LICENSED, PLAIN])
  await page.setExtraHTTPHeaders(ip())
  await openCheckout(page, 2)
  await page.getByRole('button', { name: /podziel zamówienie/i }).click()
  await fillCheckout(page)
  await expect(page.getByTestId('place-order')).toHaveText('ZŁÓŻ ZAMÓWIENIE')
  const info = page.getByTestId('checkout-payment-info')
  await expect(info).toContainText('Po złożeniu zamówienia przejdziesz do Przelewy24, gdzie zapłacisz BLIKIEM, kartą lub przelewem.')
  await expect(info).toContainText('Produkty wymagające pozwolenia rezerwujesz — umowa i zapłata w sklepie w Krakowie.')
  await shots(page, '07-checkout-split', info)
  await page.getByTestId('place-order').click()
  await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 45_000 })
  const shipId = page.url().match(/mock\/([0-9a-f-]{36})/)![1]

  // Browser "back" in a split order: the part to pay, and the reservation next to it.
  await page.goBack()
  await expect(heading(page, UNPAID)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText(RESERVED)).toBeVisible()
  await expect(page.getByTestId('related-order-status')).toHaveText('Status: Rezerwacja')
  await shots(page, '08-split-back-from-p24', page.getByTestId('related-order-status'))

  await payButton(page).click()
  await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
  await page.getByRole('button', { name: /zapłać/i }).click()
  await expect(heading(page, 'Płatność potwierdzona')).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText(RESERVED)).toBeVisible()
  await shots(page, '09-split-paid', page.getByTestId('related-order-status'))

  const ship = await orderOf(shipId)
  const base = ship.session_id.replace(/-ship$/, '')
  const [pickup] = await rest(`orders?session_id=eq.${base}-pickup&select=*`)
  expect(ship).toMatchObject({ status: 'paid', is_reservation: false })
  expect(pickup).toMatchObject({ status: 'reservation', is_reservation: true })
  expect(await attemptsOf(pickup.id)).toHaveLength(0)
  console.log('SELECT split:', ship.status, '/', pickup.status, '· payments of the reservation: 0')
  expect(await mailCount(page.request, pickup.id, 'reservation_received')).toBe(1)
})

test('RED PROOF: licensed + ordinary collected together → one reservation; 18+ without a licence → P24 as before', async ({ request }) => {
  const together = await placeOrder(request, [...one(LICENSED), ...one(PLAIN)], 'pickup')
  expect(together.status).toBe('reservation')
  expect(together.payment_url).toBeUndefined()
  expect(await attemptsOf(together.order_id)).toHaveLength(0)

  const adult = await placeOrder(request, one(ADULT), 'pickup')
  expect(adult.payment_url).toContain('/sklep/platnosc/mock/')
  expect(await orderOf(adult.order_id)).toMatchObject({ status: 'pending_payment', is_reservation: false })
  expect(await attemptsOf(adult.order_id)).toHaveLength(1)
  expect(await mailCount(request, adult.order_id, 'order_received')).toBe(1)
  expect(await mailCount(request, adult.order_id, 'reservation_received')).toBe(0)
})

test('protected: no payment for a reservation, no way around it from the request, none in the database', async ({ request }) => {
  const orderId = await reserve(request)
  const register = await request.post('/api/shop/payments/p24/register', { data: { orderId } })
  expect(register.status()).toBe(409)
  expect((await register.json()).code).toBe('NOT_PENDING')
  expect(await attemptsOf(orderId)).toHaveLength(0)

  // A body claiming something else: same reservation, or refused.
  const claims = await postCheckout(request, one(LICENSED), 'pickup', { status: 'paid', is_reservation: false, requires_license: false })
  expect(claims.status()).toBe(200)
  expect(await orderOf((await claims.json()).order_id)).toMatchObject({ status: 'reservation', is_reservation: true })
  expect((await postCheckout(request, one(LICENSED), 'own', { status: 'pending_payment' })).status()).toBeGreaterThanOrEqual(400)

  // The payment path of the database.
  expect(await rest('rpc/mark_order_paid', { method: 'POST', json: { p_order_id: orderId } }).catch(() => 'refused')).not.toBe(true)
  await expect(rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { status: 'paid' } })).rejects.toThrow(/orders_reservation_check/)
  expect((await orderOf(orderId)).status).toBe('reservation')
})

test('RED PROOF: last item reserved → unavailable in the listing, on its page, in the cart check and at checkout, until cancelled', async ({ page, request }) => {
  test.setTimeout(120_000)
  /** Another customer's listing: the card of the product (searched by its random code). */
  const listed = async (text: string) => {
    await page.goto(`/sklep?q=${last.name.split(' ')[2]}`)
    const card = page.getByTestId('product-card').filter({ hasText: last.name })
    await expect(card.getByTestId('availability')).toHaveText(text, { timeout: 15_000 })
  }
  const cartStock = async () =>
    (await (await request.post('/api/shop/cart/validate', { data: { ids: [LAST] } })).json()).products[0].stock
  const free = async () => {
    await listed('Ostatnie sztuki · tylko odbiór osobisty w Krakowie')
    expect(await cartStock()).toBe(1)
    await page.goto(`/sklep/${LAST}`)
    await expect(page.getByTestId('pdp-add')).toBeEnabled({ timeout: 15_000 })
  }
  const taken = async () => {
    await listed('Niedostępny')
    expect(await cartStock()).toBe(0)
    await page.goto(`/sklep/${LAST}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByTestId('pdp-add').and(page.locator(':enabled'))).toHaveCount(0)
    const refused = await postCheckout(request, one(LAST), 'pickup')
    expect(refused.status()).toBeGreaterThanOrEqual(400)
  }

  await free()
  const orderId = await reserve(request, LAST)
  await taken()
  await shots(page, '10-reserved-item-unavailable')

  // It is in BaseLinker by now, and a fresh stock sync does not free it either.
  expect((await orderOf(orderId)).baselinker_order_id).not.toBeNull()
  await rest(`shop_products?id=eq.${LAST}`, { method: 'PATCH', json: { synced_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() } })
  await taken()
  console.log('SELECT reserved:', JSON.stringify(await rest(`shop_reserved_stock?product_id=eq.${LAST}`)))

  await setBlStatus(request, orderId, 'Anulowane')
  await runOrdersSync(request)
  expect((await orderOf(orderId)).status).toBe('cancelled')
  await free()
  console.log('SELECT after cancelling:', JSON.stringify(await rest(`shop_reserved_stock?product_id=eq.${LAST}`)))
})

test('two customers reserve the last item at the same moment → one gets it', async ({ playwright, baseURL }) => {
  const customers = await Promise.all([0, 1, 2, 3].map(() => playwright.request.newContext({ baseURL })))
  const codes = await Promise.all(customers.map(async c => (await postCheckout(c, one(RACE), 'pickup')).status()))
  expect(codes.filter(c => c === 200)).toHaveLength(1)
  await Promise.all(customers.map(c => c.dispose()))
})

test('BaseLinker: sent as not paid with its own status; status changes cancel or collect, nothing else', async ({ request }) => {
  test.setTimeout(60_000)
  const orderId = await reserve(request)
  const { count, delivery } = await blMock(request, orderId)
  expect(count).toBe(1)
  expect(delivery).toMatchObject({ paid: 0, order_status_id: 54321 })

  for (const unknown of ['Opłacone', 'Wysłane', 'Do odebrania', 'coś nowego']) {
    await setBlStatus(request, orderId, unknown)
    await runOrdersSync(request)
    expect((await orderOf(orderId)).status, unknown).toBe('reservation')
  }
  await setBlStatus(request, orderId, 'Odebrane')
  await runOrdersSync(request)
  expect(await orderOf(orderId)).toMatchObject({ status: 'delivered', is_reservation: true })
  expect((await blMock(request, orderId)).count).toBe(1)

  // Control: a paid order still goes as paid.
  const { order_id: paidId } = await placeOrder(request, one(PLAIN), 'own')
  const [a] = await attemptsOf(paidId)
  expect((await request.post('/api/shop/payments/p24/mock-pay', { data: { orderId: paidId, p24SessionId: a.p24_session_id } })).status()).toBe(200)
  await expect.poll(async () => (await blMock(request, paidId)).delivery?.paid, { timeout: 15_000 }).toBe(1)
})

test('BaseLinker: no status id, verification mode or a test order → not sent; the sync sends it later', async ({ request }) => {
  test.setTimeout(90_000)
  const orderId = await reserve(request)
  const unsent = { baselinker_order_id: null, created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() }
  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: unsent })
  const push = (env: Record<string, string>) => {
    const run = spawnSync(process.execPath,
      ['--conditions=react-server', '--import', 'tsx', 'tests/shop/reservation/push-in-process.ts', orderId],
      { env: { ...process.env, BASELINKER_MOCK: 'true', SHOP_MODE: '', BASELINKER_STATUS_RESERVATION: '54321', ...env }, encoding: 'utf8', timeout: 25_000 })
    expect(run.status, run.stderr).toBe(0)
    return JSON.parse(run.stdout.trim().split('\n').at(-1)!).outcome
  }
  expect(push({ BASELINKER_STATUS_RESERVATION: '' })).toBe('no_status_id')
  expect(push({ BASELINKER_STATUS_RESERVATION: 'abc' })).toBe('no_status_id')
  expect(push({ SHOP_MODE: 'verification' })).toBe('mode_off')
  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { is_test: true } })
  expect(push({})).toBe('not_applicable')
  await runOrdersSync(request)
  expect((await orderOf(orderId)).baselinker_order_id).toBeNull()

  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { is_test: false } })
  await runOrdersSync(request)
  expect((await orderOf(orderId)).baselinker_order_id).not.toBeNull()
})

test('account, guest list and status page: „Rezerwacja”, axis „Zarezerwowane → Odebrane”, no raw code', async ({ page, baseURL }) => {
  test.setTimeout(90_000)
  const orderId = await reserve(page.request)
  const noRawCode = () => expect(page.locator('main').getByText(/\breservation\b|\bdelivered\b/)).toHaveCount(0)

  await page.goto(`/sklep/status/${orderId}?t=${encodeURIComponent(emailToken(orderId))}`)
  await expect(page.locator('main').getByText('Rezerwacja', { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(payButton(page)).toHaveCount(0)
  await noRawCode()

  await page.goto('/sklep/moje-zamowienia')
  await expect(page.locator('main').getByText('Rezerwacja', { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  await noRawCode()

  await accountOwning(page, baseURL!, orderId)
  await page.goto('/konto/zamowienia')
  await expect(page.locator('main').getByText('Rezerwacja', { exact: true }).first()).toBeVisible()
  await noRawCode()
  await page.goto(`/konto/zamowienia/${orderId}`)
  const axis = page.getByTestId('order-axis')
  await expect(axis).toHaveText(/^\s*Zarezerwowane\s*Odebrane\s*$/)
  await expect(page.getByTestId('axis-reservation')).toHaveAttribute('aria-current', 'step')
  await expect(payButton(page)).toHaveCount(0)
  await noRawCode()
  await shots(page, '11-account-axis-reserved', axis)

  await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { status: 'delivered' } })
  await page.reload()
  await expect(page.getByTestId('axis-delivered')).toHaveAttribute('aria-current', 'step')
  await expect(page.locator('main').getByText('Dostarczone')).toHaveCount(0)
  await noRawCode()
  await shots(page, '12-account-axis-collected', axis)
})
