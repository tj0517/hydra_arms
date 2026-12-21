/**
 * HA-3.18 — audit 27: closed cart takes no focus, open cart keeps it, "×" and the burger have
 * names, Escape closes the mobile menu, contact inputs have labels.
 */
import { test, expect } from '@playwright/test'
import { giveConsent, waitLoader } from './helpers'

const PANEL = '.fixed.right-0.top-0.h-full' // cart panel (the audit's selector + h-full, so the header doesn't match)

test.beforeEach(async ({ page, request }) => {
  await giveConsent(page)
  const res = await request.get('/api/shop/products?category=9002')
  const { products } = await res.json()
  const product = products.find((p: { id: number }) => p.id === 309001)
  expect(product).toBeTruthy()
  await page.addInitScript((cart) => { localStorage.setItem('hydra-cart', cart) },
    JSON.stringify([{ product, quantity: 1 }]))
})

test('closed cart: Tab never lands inside the cart panel', async ({ page }) => {
  await page.goto('/sklep/309001')
  await page.waitForTimeout(2000)
  const inside: string[] = []
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate((sel) => {
      const a = document.activeElement as HTMLElement | null
      return a?.closest(sel) ? (a.innerText || a.getAttribute('aria-label') || a.tagName).trim().slice(0, 20) : null
    }, PANEL)
    if (r) inside.push(r)
  }
  expect(inside).toEqual([])
})

test('open cart: focus moves in, Tab stays in, Escape closes and returns focus', async ({ page }) => {
  await page.goto('/sklep/309001')
  await page.waitForTimeout(2000)
  const trigger = page.getByTestId('cart-trigger')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  const inPanel = () => page.evaluate((sel) => !!document.activeElement?.closest(sel), PANEL)
  expect(await inPanel(), 'focus moved into the open cart').toBe(true)
  const stays: boolean[] = []
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); stays.push(await inPanel()) }
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Shift+Tab'); stays.push(await inPanel()) }
  expect(stays.every(Boolean), `Tab stays in the cart: ${stays.join(',')}`).toBe(true)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  expect(await inPanel()).toBe(false)
  await expect(trigger).toBeFocused()
})

test('the "×" close button and the burger have accessible names', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/sklep')
  await page.waitForTimeout(1500)
  await page.getByTestId('cart-trigger').click()
  await expect(page.locator(PANEL).getByRole('button', { name: 'Zamknij koszyk' })).toBeVisible()
  await page.keyboard.press('Escape')
  const burger = page.locator('nav button[aria-controls="mobile-menu"]')
  await expect(burger).toHaveAccessibleName(/menu/i)
  await expect(burger).toHaveAttribute('aria-expanded', 'false')
})

test('Escape closes the mobile menu; the closed menu takes no focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/uslugi')
  await page.waitForTimeout(1500)
  const menu = page.locator('div.fixed.inset-0').filter({ has: page.getByRole('link', { name: 'Usługi', exact: false }) }).last()
  const opacity = () => menu.evaluate((e) => getComputedStyle(e).opacity)
  await page.getByRole('button', { name: /menu/i }).click()
  await page.waitForTimeout(700)
  expect(await opacity()).toBe('1')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  expect(await opacity(), 'menu closed by Escape').toBe('0')
  const focusedInMenu = []
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    focusedInMenu.push(await menu.evaluate((m) => m.contains(document.activeElement)))
  }
  expect(focusedInMenu.some(Boolean), 'closed menu takes focus').toBe(false)
})

test('contact form: every field has a label', async ({ page }) => {
  await page.goto('/kontakt')
  await waitLoader(page)
  await page.waitForTimeout(1500)
  const unlabelled = await page.locator('main input:visible, main textarea:visible, main select:visible').evaluateAll((a) =>
    a.filter((x) => {
      const el = x as HTMLInputElement
      if (el.type === 'checkbox' || el.type === 'file') return false
      return !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')
    }).map((x) => (x as HTMLInputElement).name || (x as HTMLInputElement).placeholder || x.tagName))
  expect(unlabelled).toEqual([])
  await expect(page.getByLabel('IMIĘ I NAZWISKO')).toBeVisible()
  await expect(page.getByLabel('ADRES EMAIL')).toBeVisible()
  await expect(page.getByLabel('TREŚĆ WIADOMOŚCI')).toBeVisible()
})
