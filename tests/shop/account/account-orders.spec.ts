/**
 * HA-3.19 · my orders and profile: each account sees only its own orders (page and API), every
 * order status has a Polish label, profile changes are saved and validated on the server.
 * Seed accounts A (5 orders, one per status) and B (1 order) — supabase/seed.sql.
 */
import { test, expect } from '@playwright/test'
import {
  ORDER_B, ORDERS_A, SEED_A, SEED_PASSWORD, shot, signIn, signUpConfirmed, skipCookieBanner, uniqueEmail,
} from './helpers'

// Every value of orders_status_check (read on prod and local 2026-12-21) → its label.
const LABELS = {
  pending_payment: 'Czeka na płatność',
  paid: 'Opłacone',
  shipped: 'Wysłane',
  delivered: 'Dostarczone',
  cancelled: 'Anulowane',
} as const

const short = (id: string) => `#${id.slice(0, 8).toUpperCase()}`

test.beforeEach(async ({ page }) => {
  await skipCookieBanner(page)
})

test.describe('orders of signed-in account A', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/konto/login')
    await signIn(page, SEED_A.email, SEED_PASSWORD)
    await expect(page).toHaveURL(/\/konto$/)
  })

  test('list shows only A\'s orders, never B\'s', async ({ page }) => {
    await page.goto('/konto/zamowienia')
    for (const id of Object.values(ORDERS_A)) {
      await expect(page.getByText(short(id))).toBeVisible()
    }
    await expect(page.getByText(short(ORDER_B))).toHaveCount(0)
    await shot(page, '06-orders')
  })

  test('B\'s order page shows no data of B (404)', async ({ page }) => {
    const res = await page.goto(`/konto/zamowienia/${ORDER_B}`)
    expect(res?.status()).toBe(404)
    await expect(page.getByText(short(ORDER_B))).toHaveCount(0)
    await expect(page.getByText('Próbny')).toHaveCount(0)
    await expect(page.getByText('konto-b@example.com')).toHaveCount(0)
  })

  test('GET /api/shop/orders/{B} as A → 404, no data', async ({ page }) => {
    const res = await page.request.get(`/api/shop/orders/${ORDER_B}`)
    expect(res.status()).toBe(404)
    const body = await res.text()
    expect(body).not.toContain('konto-b@example.com')
    expect(body).not.toContain('Próbny')
  })

  test('A\'s own order works in the API (control for the 404 above)', async ({ page }) => {
    const res = await page.request.get(`/api/shop/orders/${ORDERS_A.paid}`)
    expect(res.status()).toBe(200)
    expect((await res.json()).id).toBe(ORDERS_A.paid)
  })

  test('every order status has a Polish label on the dashboard, the list and the detail page', async ({ page }) => {
    const raw = Object.keys(LABELS)
    for (const path of ['/konto', '/konto/zamowienia']) {
      await page.goto(path)
      for (const code of raw) await expect(page.locator('main').getByText(code, { exact: true })).toHaveCount(0)
    }
    // Dashboard: 5 newest = all of A's
    await page.goto('/konto')
    for (const label of Object.values(LABELS)) await expect(page.locator('main').getByText(label, { exact: true }).first()).toBeVisible()
    await shot(page, '06b-dashboard')
    await page.goto('/konto/zamowienia')
    for (const label of Object.values(LABELS)) await expect(page.locator('main').getByText(label, { exact: true }).first()).toBeVisible()
    for (const [code, id] of Object.entries(ORDERS_A)) {
      await page.goto(`/konto/zamowienia/${id}`)
      await expect(page.locator('main').getByText(LABELS[code as keyof typeof LABELS], { exact: true }).first()).toBeVisible()
      await expect(page.locator('main').getByText(code, { exact: true })).toHaveCount(0)
    }
    await page.goto(`/konto/zamowienia/${ORDERS_A.pending_payment}`)
    await shot(page, '07-order-detail')
  })
})

test('signed out: GET /api/shop/orders/{id} → 401', async ({ request }) => {
  const res = await request.get(`/api/shop/orders/${ORDERS_A.paid}`)
  expect(res.status()).toBe(401)
})

test.describe('fresh account', () => {
  test('empty order list, and a profile change is saved with a Polish message', async ({ page, baseURL }) => {
    const email = uniqueEmail('profile')
    await signUpConfirmed(page, baseURL!, email, 'Profil-Haslo-123')

    await page.goto('/konto/zamowienia')
    await expect(page.getByText('Brak zamówień')).toBeVisible()
    await shot(page, '08-orders-empty')

    await page.goto('/konto/profil')
    const first = page.getByRole('textbox', { name: /^Imię/ })
    const last = page.getByRole('textbox', { name: /^Nazwisko/ })
    await expect(first).toHaveValue('Test')

    // Server-side validation: too long → Polish message, nothing saved.
    await first.fill('X'.repeat(61))
    await page.getByRole('button', { name: /zapisz/i }).first().click()
    await expect(page.getByText('Imię i nazwisko mogą mieć najwyżej 60 znaków, bez znaków specjalnych.')).toBeVisible()

    await first.fill('Zofia')
    await last.fill('Zmieniona')
    await page.getByRole('button', { name: /zapisz/i }).first().click()
    await expect(page.getByText('Dane zostały zaktualizowane')).toBeVisible()
    await shot(page, '09-profile-saved')

    await page.goto('/konto')
    await expect(page.getByRole('heading', { name: 'Zofia Zmieniona' })).toBeVisible()
  })
})
