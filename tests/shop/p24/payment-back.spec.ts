/**
 * HA-3.17 · back from P24, waiting for the payment, „Zapłać” later, no second payment, and an order
 * paid by a customer who never came back.
 * Requires: local Supabase stack, P24_MODE=mock.
 */
import { test, expect } from '@playwright/test'
import {
  accountOwning, attemptsOf, emailToken, fillCheckout, heading, mailCount, openCheckout, orderOf, p24Says, PAID, payButton, placeOrder, quiet, rest,
  runOrdersSync, savedCart, saveCart, shots, UNPAID, WAITING, ip,
} from '../reservation/helpers'

const PLAIN = 301001 // standard, shippable (seed)
const plainOrder = async (request: Parameters<typeof placeOrder>[0]) =>
  (await placeOrder(request, [{ product_id: PLAIN, quantity: 1 }], 'own')).order_id
const contact = (page: import('@playwright/test').Page) => page.getByRole('link', { name: 'Skontaktuj się z nami' })

test.beforeEach(async ({ page }) => { await quiet(page) })

test.describe('browser "back" from P24', () => {
  test('RED PROOF: order created, back without paying → the order with „Zapłać”, not an empty cart', async ({ page }) => {
    test.setTimeout(90_000)
    await saveCart(page, [PLAIN])
    await page.setExtraHTTPHeaders(ip())
    await openCheckout(page, 1)
    await fillCheckout(page)
    await page.getByTestId('place-order').click()
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 45_000 })
    const orderId = page.url().match(/mock\/([0-9a-f-]{36})/)![1]

    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/sklep/zamowienie/${orderId}$`))
    await expect(heading(page, UNPAID)).toBeVisible({ timeout: 20_000 })
    await expect(payButton(page)).toBeVisible()
    await expect(contact(page)).toHaveCount(0)
    await expect(page.locator('main').getByText(/koszyk jest pusty/i)).toHaveCount(0)
    expect(await savedCart(page)).toBe(0)
    await shots(page, '01-back-from-p24', heading(page, UNPAID))

    // The page is usable: „Zapłać” leads to a new payment, and "back" from there works again.
    await payButton(page).click()
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    await page.goBack()
    await expect(payButton(page)).toBeEnabled({ timeout: 20_000 })
  })
})

// A browser may bring a page back from memory exactly as it was left (pageshow, persisted). Headless
// Chromium never does, so the page is kept alive (the payment page answers 204) and told it was restored.
test.describe('page restored from the browser\'s memory', () => {
  const restored = (page: import('@playwright/test').Page) =>
    page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))

  test('the checkout → loads the order with „Zapłać”', async ({ page }) => {
    test.setTimeout(60_000)
    await saveCart(page, [PLAIN])
    await page.setExtraHTTPHeaders(ip())
    await openCheckout(page, 1)
    await fillCheckout(page)
    await page.route('**/sklep/platnosc/mock/**', r => r.fulfill({ status: 204 }))
    await page.getByTestId('place-order').click()
    await page.waitForURL(/\/sklep\/zamowienie\/[0-9a-f-]{36}$/, { timeout: 45_000 })
    await restored(page)
    await expect(heading(page, UNPAID)).toBeVisible({ timeout: 20_000 })
    await expect(payButton(page)).toBeEnabled()
  })

  test('the order page left through „Zapłać” → the button works again', async ({ page }) => {
    const orderId = await plainOrder(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}`)
    await page.route('**/sklep/platnosc/mock/**', r => r.fulfill({ status: 204 }))
    await payButton(page).click({ timeout: 20_000 })
    const busy = page.getByRole('button', { name: 'PRZEKIEROWANIE...' })
    await expect(busy).toBeDisabled()
    await expect.poll(async () => (await attemptsOf(orderId)).length).toBe(2)
    await page.waitForTimeout(500)
    await expect(busy).toBeDisabled()
    await restored(page)
    await expect(payButton(page)).toBeEnabled()
  })
})

test.describe('return through P24\'s own link', () => {
  test('RED PROOF: no payment for 30 s → waiting text and contact, no pay button, also after refresh; then paid', async ({ page }) => {
    test.setTimeout(120_000)
    const { order_id: orderId, payment_url } = await placeOrder(page.request, [{ product_id: PLAIN, quantity: 1 }], 'own')
    await page.goto(payment_url!)
    await page.getByRole('button', { name: /anuluj/i }).click() // the mock returns the way P24 does
    await page.waitForURL(/\/sklep\/zamowienie\/.+powrot=1/, { timeout: 30_000 })

    const waiting = async () => {
      await expect(heading(page, WAITING)).toBeVisible({ timeout: 20_000 })
      await expect(page.getByText('Płatność się nie udała?')).toBeVisible()
      await expect(contact(page)).toHaveAttribute('href', '/kontakt')
      await expect(page.getByRole('button', { name: /zapłać/i })).toHaveCount(0)
      await expect(page.getByText(/nie doszła do skutku/)).toHaveCount(0)
    }
    await waiting()
    await page.waitForTimeout(30_000)
    await waiting()
    await page.reload()
    await waiting()
    await shots(page, '02-waiting', heading(page, WAITING))

    await p24Says((await attemptsOf(orderId))[0], 'paid')
    await expect(heading(page, PAID)).toBeVisible({ timeout: 40_000 })
    await expect(contact(page)).toHaveCount(0)
  })

  test('the URL parameter only picks a text: it never shows an unpaid order as paid, or a paid one as waiting', async ({ page }) => {
    const orderId = await plainOrder(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}?powrot=1&status=paid`)
    await expect(heading(page, WAITING)).toBeVisible({ timeout: 20_000 })
    await p24Says((await attemptsOf(orderId))[0], 'paid')
    await expect(heading(page, PAID)).toBeVisible({ timeout: 40_000 })
    await page.reload()
    await expect(heading(page, PAID)).toBeVisible({ timeout: 20_000 })
  })
})

test.describe('the unpaid order opened later', () => {
  test('RED PROOF: from the e-mail link, on another device → „Zapłać” → a new payment', async ({ request, page }) => {
    const orderId = await plainOrder(request)
    await page.goto(`/sklep/status/${orderId}?t=${encodeURIComponent(emailToken(orderId))}`)
    await expect(page.getByText('Czeka na płatność')).toBeVisible({ timeout: 20_000 })
    await shots(page, '03-status-page-pay', payButton(page))
    await payButton(page).click()
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    expect(await attemptsOf(orderId)).toHaveLength(2)
  })

  test('RED PROOF: from the account → „Zapłać” → a new payment; the axis shows „Czeka na płatność”', async ({ page, request, baseURL }) => {
    test.setTimeout(60_000)
    const orderId = await plainOrder(request) // placed elsewhere: the account alone must be enough
    await accountOwning(page, baseURL!, orderId)
    await page.goto(`/konto/zamowienia/${orderId}`)
    const axis = page.getByTestId('order-axis')
    await expect(axis.getByText('Czeka na płatność')).toBeVisible()
    await expect(page.getByTestId('axis-pending_payment')).toHaveAttribute('aria-current', 'step')
    await expect(page.locator('main').getByText('pending_payment')).toHaveCount(0)
    await shots(page, '04-account-axis-unpaid', axis)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await axis.evaluate(el => el.scrollWidth <= el.clientWidth), 'the axis fits 390 px').toBe(true)
    await payButton(page).click()
    await page.waitForURL(/\/sklep\/platnosc\/mock\//, { timeout: 30_000 })
    expect(await attemptsOf(orderId)).toHaveLength(2)

    await rest(`orders?id=eq.${orderId}`, { method: 'PATCH', json: { status: 'shipped' } })
    await page.goto(`/konto/zamowienia/${orderId}`)
    await expect(page.getByTestId('axis-shipped')).toHaveAttribute('aria-current', 'step')
    await expect(axis.getByText('Złożone')).toBeVisible()
    await expect(payButton(page)).toHaveCount(0)
  })
})

test.describe('no second payment', () => {
  test('RED PROOF: the first attempt is paid at P24 but unconfirmed → no new attempt, the order becomes paid', async ({ page }) => {
    test.setTimeout(60_000)
    const orderId = await plainOrder(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}`)
    await expect(payButton(page)).toBeVisible({ timeout: 20_000 })
    await p24Says((await attemptsOf(orderId))[0], 'paid') // the transfer arrives while the page is open
    await payButton(page).click()
    await expect(heading(page, PAID)).toBeVisible({ timeout: 40_000 })
    expect(await attemptsOf(orderId)).toHaveLength(1)
    expect((await orderOf(orderId)).status).toBe('paid')
    console.log('SELECT order_payments:', JSON.stringify((await attemptsOf(orderId)).map(a => a.status)), '· orders.status:', (await orderOf(orderId)).status)
  })

  test('RED PROOF: P24 cannot be asked → message, no new attempt; the retry works once P24 answers', async ({ page }) => {
    const orderId = await plainOrder(page.request)
    await page.goto(`/sklep/zamowienie/${orderId}`)
    await expect(payButton(page)).toBeVisible({ timeout: 20_000 })
    const [first] = await attemptsOf(orderId)
    await p24Says(first, 'unknown')
    await payButton(page).click()
    await expect(page.getByTestId('pay-error')).toHaveText('Nie udało się sprawdzić poprzedniej płatności. Spróbuj ponownie za chwilę.')
    expect(await attemptsOf(orderId)).toHaveLength(1)

    await rest(`order_payments?id=eq.${first.id}`, { method: 'PATCH', json: { p24_session_id: first.p24_session_id } })
    const res = await page.request.post('/api/shop/payments/p24/register', { data: { orderId } })
    expect(res.status()).toBe(200)
    expect(await attemptsOf(orderId)).toHaveLength(2)
  })

  test('RED PROOF: an older attempt is the paid one → found too', async ({ request }) => {
    const orderId = await plainOrder(request)
    const register = () => request.post('/api/shop/payments/p24/register', { data: { orderId } })
    expect((await register()).status()).toBe(200)
    await p24Says((await attemptsOf(orderId))[0], 'paid')
    const refused = await register()
    expect(refused.status()).toBe(409)
    expect((await refused.json()).code).toBe('PAYMENT_FOUND')
    expect(await attemptsOf(orderId)).toHaveLength(2)
    await expect.poll(async () => (await orderOf(orderId)).status, { timeout: 20_000 }).toBe('paid')
  })
})

test.describe('paid without returning', () => {
  test('RED PROOF: one orders/sync → paid, e-mail sent; an unpaid order stays pending_payment', async ({ request }) => {
    test.setTimeout(90_000)
    const paid = await plainOrder(request)
    const unpaid = await plainOrder(request)
    await p24Says((await attemptsOf(paid))[0], 'paid')
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    for (const id of [paid, unpaid]) await rest(`order_payments?order_id=eq.${id}`, { method: 'PATCH', json: { created_at: hourAgo } })

    await runOrdersSync(request)
    expect((await orderOf(paid)).status).toBe('paid')
    expect((await attemptsOf(paid))[0].status).toBe('verified')
    expect((await orderOf(unpaid)).status).toBe('pending_payment')
    expect((await attemptsOf(unpaid))[0].status).toBe('registered')
    await expect.poll(() => mailCount(request, paid, 'payment_received'), { timeout: 10_000 }).toBe(1)
    console.log('SELECT orders.status after one sync:', (await orderOf(paid)).status, '/', (await orderOf(unpaid)).status)

    await runOrdersSync(request) // once more changes nothing
    expect(await mailCount(request, paid, 'payment_received')).toBe(1)
  })
})
