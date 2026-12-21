/**
 * HA-3.19 · helpers for the account tests: seed accounts, local inbox (Mailpit), sign-in.
 * Local stack only — playwright.config.ts refuses to start against prod (assertNotProd).
 */
import { expect, type Page } from '@playwright/test'

/** Fictional seed accounts (supabase/seed.sql). Test-only password, local stack only. */
export const SEED_PASSWORD = 'Hydra-Seed-Konto-1'
export const SEED_A = { email: 'konto-a@example.com', id: '00000000-0000-4000-8000-00000000a001' }
export const SEED_B = { email: 'konto-b@example.com', id: '00000000-0000-4000-8000-00000000b001' }
export const ORDERS_A = {
  pending_payment: 'a3191001-0000-4000-8000-000000000001',
  paid: 'a3191002-0000-4000-8000-000000000002',
  shipped: 'a3191003-0000-4000-8000-000000000003',
  delivered: 'a3191004-0000-4000-8000-000000000004',
  cancelled: 'a3191005-0000-4000-8000-000000000005',
} as const
export const ORDER_B = 'b3191001-0000-4000-8000-000000000001'

export const SUBJECT_CONFIRM = '[ HYDRA ARMS ] Potwierdź adres e-mail'
export const SUBJECT_RESET = '[ HYDRA ARMS ] Ustaw nowe hasło'

export const SHOTS = '.playwright-mcp/ha-3.19-after'

/** Mailpit listens on the API port + 3 (Supabase CLI layout: …21 API, …24 inbox). */
export function inboxUrl(): string {
  const api = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321')
  if (!['127.0.0.1', 'localhost'].includes(api.hostname)) throw new Error('inbox: local stack only')
  return `http://127.0.0.1:${Number(api.port) + 3}`
}

let counter = 0
export function uniqueEmail(tag: string): string {
  counter += 1
  return `ha319-${tag}-${Date.now().toString(36)}${counter}${Math.random().toString(36).slice(2, 6)}@example.com`
}

interface InboxMessage { ID: string; Subject: string; To: { Address: string }[] }

export async function messagesTo(address: string): Promise<InboxMessage[]> {
  const res = await fetch(`${inboxUrl()}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)
  if (!res.ok) throw new Error(`inbox search ${res.status}`)
  const body = await res.json() as { messages: InboxMessage[] }
  return body.messages ?? []
}

/** Waits for the n-th message (1-based) with this subject to this address; returns its id + HTML. */
export async function waitForMail(address: string, subject: string, nth = 1): Promise<{ id: string; html: string }> {
  let found: InboxMessage | undefined
  await expect.poll(async () => {
    const list = (await messagesTo(address)).filter(m => m.Subject === subject)
    found = list.length >= nth ? list[0] : undefined // newest first
    return list.length
  }, { timeout: 20_000, message: `mail "${subject}" #${nth} to ${address}` }).toBeGreaterThanOrEqual(nth)
  const res = await fetch(`${inboxUrl()}/api/v1/message/${found!.ID}`)
  const msg = await res.json() as { HTML: string }
  return { id: found!.ID, html: msg.HTML }
}

/** The callback link from a template, moved onto the server under test (path + query unchanged). */
export function linkFrom(html: string, baseURL: string): string {
  const m = html.match(/href="([^"]*\/auth\/callback\?token_hash=[^"]+)"/)
  if (!m) throw new Error('no /auth/callback link in the e-mail')
  const raw = new URL(m[1].replace(/&amp;/g, '&'))
  return `${baseURL}${raw.pathname}${raw.search}`
}

/** Opens a captured e-mail in Mailpit's HTML view and saves a screenshot. */
export async function shotMail(page: Page, id: string, name: string) {
  await page.goto(`${inboxUrl()}/view/${id}.html`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
}

/** Cookie banner answered "only necessary", so it does not cover the screens. */
export async function skipCookieBanner(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }))
  })
}

export async function shot(page: Page, name: string) {
  await page.waitForTimeout(2000) // GSAP / Lenis settle
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

export const emailField = (page: Page) => page.getByRole('textbox', { name: /^Email/ })

export async function signIn(page: Page, email: string, password: string) {
  await emailField(page).fill(email)
  await page.locator('input[type=password]').fill(password)
  await page.getByRole('button', { name: 'ZALOGUJ SIĘ' }).click()
}

/** Real sign-up through the form + the confirmation link from the inbox. Ends signed in on /konto. */
export async function signUpConfirmed(page: Page, baseURL: string, email: string, password: string) {
  await page.goto('/konto/rejestracja')
  await fillSignUp(page, email, password)
  await expect(page.getByRole('heading', { name: 'Sprawdź email' })).toBeVisible()
  const { html } = await waitForMail(email, SUBJECT_CONFIRM)
  await page.goto(linkFrom(html, baseURL))
  await expect(page).toHaveURL(/\/konto$/)
}

export async function fillSignUp(page: Page, email: string, password: string, first = 'Test', last = 'Klient') {
  await page.getByRole('textbox', { name: /^Imię/ }).fill(first)
  await page.getByRole('textbox', { name: /^Nazwisko/ }).fill(last)
  await emailField(page).fill(email)
  const pw = page.locator('input[type=password]')
  await pw.nth(0).fill(password)
  await pw.nth(1).fill(password)
  await page.getByRole('button', { name: 'UTWÓRZ KONTO' }).click()
}
