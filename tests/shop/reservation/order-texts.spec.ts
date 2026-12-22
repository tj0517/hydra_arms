/**
 * HA-3.17 (review, tj 2026-12-21) · what an order says about its other half and about the pickup,
 * for every status, on the order page and in the account. The rules live in src/lib/shop/orderTexts.ts.
 */
import { test, expect, type Page } from '@playwright/test'
import { accountOwning, makeProduct, orderOf, placeOrder, postCheckout, quiet, removeProducts, rest, shots } from './helpers'

const LICENSED = 399211
const PLAIN = 399212
const ADULT = 399213 // 18+, no licence: an ordinary pickup order

const WILL_SHIP = 'Pozostałe produkty wyślemy kurierem w osobnym zamówieniu.'
const SHIPPED = 'Pozostałe produkty zostały wysłane kurierem w osobnym zamówieniu.'
const RESERVED_PICKUP = 'Towar czeka na Ciebie w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.'
const ORDINARY_PICKUP = 'Zamówienie przygotowane do odbioru osobistego w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.'

test.describe.configure({ mode: 'default' }) // one worker: the products are shared
test.beforeAll(async () => {
  await makeProduct(LICENSED, { stock: 50, requires_license: true })
  await makeProduct(PLAIN, { stock: 50 })
  await makeProduct(ADULT, { stock: 50, age_min: 18 })
})
test.afterAll(async () => { await removeProducts([LICENSED, PLAIN, ADULT]) })
test.beforeEach(async ({ page }) => { await quiet(page) })

const one = (id: number) => [{ product_id: id, quantity: 1 }]
const setStatus = (id: string, status: string) => rest(`orders?id=eq.${id}`, { method: 'PATCH', json: { status } })

/** Opens the order as the guest who placed it, or signed in to the account that owns it. */
const PAGES = [
  { name: 'order page', path: '/sklep/zamowienie/' },
  { name: 'account', path: '/konto/zamowienia/' },
] as const

const split = (page: Page) => page.locator('section, div').filter({ has: page.getByTestId('related-order-status') }).last()
const pickupBox = (page: Page) => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Odbiór osobisty', exact: true }) })

for (const { name, path } of PAGES) {
  test(`RED PROOF: ${name} — the shipped half of a split order, by its status`, async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    const key = crypto.randomUUID()
    const leg = async (id: number, route: 'own' | 'pickup', suffix: string) => {
      const res = await postCheckout(page.request, one(id), route, { idempotency_key: `${key}${suffix}` })
      expect(res.status(), await res.text()).toBe(200)
      return (await res.json()).order_id as string
    }
    const ship = await leg(PLAIN, 'own', '-ship')
    const pickup = await leg(LICENSED, 'pickup', '-pickup')
    if (name === 'account') {
      await accountOwning(page, baseURL!, pickup)
      await rest(`orders?id=eq.${ship}`, { method: 'PATCH', json: { user_id: (await orderOf(pickup)).user_id } })
    }

    for (const [status, label, text] of [
      ['pending_payment', 'Czeka na płatność', WILL_SHIP],
      ['paid', 'Opłacone', WILL_SHIP],
      ['shipped', 'Wysłane', SHIPPED],
      ['delivered', 'Dostarczone', SHIPPED],
      ['cancelled', 'Anulowane', null],
    ] as const) {
      await setStatus(ship, status)
      await page.goto(path + pickup)
      await expect(page.getByTestId('related-order-status')).toHaveText(`Status: ${label}`, { timeout: 20_000 })
      await expect.soft(split(page).getByText(/^Pozostałe produkty/), status).toHaveText(text ? [text] : [])
      if (name === 'order page' && status === 'paid') await shots(page, '14-split-pickup-before-shipping', page.getByTestId('related-order-status'))
      if (name === 'order page' && status === 'shipped') await shots(page, '15-split-pickup-after-shipping', page.getByTestId('related-order-status'))
    }

    // The other way round: the shipped half about the reservation (tj 2026-12-22: no sentence once it is over).
    for (const [status, label, text] of [
      ['reservation', 'Rezerwacja', 'Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie'],
      ['delivered', 'Odebrane', null],
      ['cancelled', 'Anulowane', null],
    ] as const) {
      await setStatus(pickup, status)
      await page.goto(path + ship)
      await expect(page.getByTestId('related-order-status')).toHaveText(`Status: ${label}`, { timeout: 20_000 })
      await expect.soft(split(page).getByText(/^(Pozostałe produkty|Rezerwacja przyjęta)/), `reservation ${status}`).toHaveText(text ? [text] : [])
      if (name === 'order page' && status === 'delivered') await shots(page, '18-split-shipped-half-reservation-collected', page.getByTestId('related-order-status'))
    }
  })

  test(`RED PROOF: ${name} — the pickup box of a reservation, by its status; other pickup orders as before`, async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    const reservation = (await placeOrder(page.request, one(LICENSED), 'pickup')).order_id
    const adult = (await placeOrder(page.request, one(ADULT), 'pickup')).order_id
    if (name === 'account') {
      await accountOwning(page, baseURL!, reservation)
      await rest(`orders?id=eq.${adult}`, { method: 'PATCH', json: { user_id: (await orderOf(reservation)).user_id } })
    }

    for (const [status, text] of [['reservation', RESERVED_PICKUP], ['delivered', null], ['cancelled', null]] as const) {
      await setStatus(reservation, status)
      await page.goto(path + reservation)
      const box = pickupBox(page)
      await expect(box.getByText('test@example.com')).toBeVisible({ timeout: 20_000 }) // the box itself stays
      await expect.soft(box.getByText(/Skontaktujemy się z Tobą/), status).toHaveText(text ? [text] : [])
      await expect.soft(box.getByText(/przygotowane do odbioru/), status).toHaveCount(0)
      if (name === 'order page' && status === 'reservation') await shots(page, '16-reservation-page', box)
      if (name === 'account' && status === 'delivered') await shots(page, '17-account-collected-reservation', box)
    }

    for (const status of ['pending_payment', 'paid', 'delivered', 'cancelled']) {
      await setStatus(adult, status)
      await page.goto(path + adult)
      await expect(pickupBox(page).getByText(ORDINARY_PICKUP), status).toBeVisible({ timeout: 20_000 })
    }
  })
}
