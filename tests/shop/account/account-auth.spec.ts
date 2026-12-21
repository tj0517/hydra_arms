/**
 * HA-3.19 · customer account: sign-up, sign-in, password reset, return path, link states,
 * neutral messages. Local stack only; e-mails are read from the local inbox (Mailpit).
 */
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { safeNext } from '../../../src/lib/auth/safeNext'
import {
  SEED_A, SEED_B, SEED_PASSWORD, SUBJECT_CONFIRM, SUBJECT_RESET,
  emailField, fillSignUp, linkFrom, messagesTo, shot, shotMail, signIn, signUpConfirmed,
  skipCookieBanner, uniqueEmail, waitForMail,
} from './helpers'

// Local Auth sends at most one e-mail per address per second (config.toml max_frequency = "1s").
const SEND_INTERVAL_MS = 1500

test.beforeEach(async ({ page }) => {
  await skipCookieBanner(page)
})

test.describe('sign-up and sign-in', () => {
  test('sign-up → confirmation e-mail in the shop style → link signs the customer in', async ({ page, baseURL }) => {
    const email = uniqueEmail('signup')
    await page.goto('/konto/rejestracja')
    await shot(page, '02-signup')
    await fillSignUp(page, email, 'Nowe-Haslo-123', 'Ewa', 'Przykładowa')
    await expect(page.getByRole('heading', { name: 'Sprawdź email' })).toBeVisible()
    await expect(page.getByText(`Wysłaliśmy link aktywacyjny na adres ${email}.`, { exact: false })).toBeVisible()
    await shot(page, '02b-signup-check-inbox')

    const mail = await waitForMail(email, SUBJECT_CONFIRM)
    expect(mail.html).toContain('hydra-arms:~/konto')
    expect(mail.html).toContain('&gt; AKTYWACJA KONTA')
    expect(mail.html).toContain('Aktywuj konto')
    expect(mail.html).toContain('Link jest jednorazowy i ważny przez godzinę.')
    expect(mail.html).toContain('KRS&nbsp;0001111593')
    await shotMail(page, mail.id, '10-mail-confirmation')

    await page.goto(linkFrom(mail.html, baseURL!))
    await expect(page).toHaveURL(/\/konto$/)
    await expect(page.getByRole('heading', { name: 'Ewa Przykładowa' })).toBeVisible()
    // Header shows the account (the shop header: [ Konto ] instead of [ Zaloguj ]).
    await page.goto('/sklep')
    await expect(page.locator('nav a[href="/konto"]').first()).toBeVisible()
    await expect(page.locator('nav a[href="/konto/login"]')).toHaveCount(0)
  })

  test('wrong password → Polish message', async ({ page }) => {
    await page.goto('/konto/login')
    await signIn(page, SEED_A.email, 'zle-haslo-123')
    await expect(page.locator('main [role=alert]')).toHaveText('Nieprawidłowy email lub hasło')
    await shot(page, '01-login-wrong-password')
  })

  test('not yet confirmed: Polish message only with the right password, and "send again" sends a new link', async ({ page }) => {
    const email = uniqueEmail('unconfirmed')
    await page.goto('/konto/rejestracja')
    await fillSignUp(page, email, 'Nowe-Haslo-123')
    await waitForMail(email, SUBJECT_CONFIRM)

    await page.goto('/konto/login')
    await signIn(page, email, 'zle-haslo-123')
    await expect(page.locator('main [role=alert]')).toHaveText('Nieprawidłowy email lub hasło')

    await signIn(page, email, 'Nowe-Haslo-123')
    await expect(page.locator('main [role=alert]')).toContainText('Konto nie jest jeszcze aktywne.')
    await shot(page, '01b-login-not-confirmed')
    await page.waitForTimeout(SEND_INTERVAL_MS)
    await page.getByRole('button', { name: /Wyślij link aktywacyjny ponownie/ }).click()
    await expect(page.locator('main [role=status]')).toHaveText(`Wysłaliśmy link aktywacyjny na adres ${email}.`)
    await waitForMail(email, SUBJECT_CONFIRM, 2)
  })

  test('sign-out returns to sign-in; the header and /konto/* treat the customer as signed out', async ({ page }) => {
    await page.goto('/konto/login')
    await signIn(page, SEED_A.email, SEED_PASSWORD)
    await expect(page).toHaveURL(/\/konto$/)
    await page.getByRole('button', { name: '[ WYLOGUJ ]' }).click()
    await expect(page).toHaveURL(/\/konto\/login$/)
    await page.goto('/sklep')
    await expect(page.locator('nav a[href="/konto/login"]').first()).toBeVisible()
    await page.goto('/konto/zamowienia')
    await expect(page).toHaveURL(/\/konto\/login\?next=%2Fkonto%2Fzamowienia$/)
  })
})

test.describe('password reset', () => {
  test('"Nie pamiętam hasła" → e-mail → new password → old one no longer works', async ({ page, baseURL }) => {
    const email = uniqueEmail('reset')
    await signUpConfirmed(page, baseURL!, email, 'Stare-Haslo-123')
    await page.getByRole('button', { name: '[ WYLOGUJ ]' }).click()
    await expect(page).toHaveURL(/\/konto\/login$/)

    await page.getByRole('link', { name: 'Nie pamiętam hasła →' }).click()
    await expect(page.getByRole('heading', { name: 'Nie pamiętam hasła' })).toBeVisible()
    await shot(page, '03-reset-request')
    await emailField(page).fill(email)
    await page.getByRole('button', { name: 'WYŚLIJ LINK' }).click()
    await expect(page.getByText(`Wysłaliśmy link do ustawienia nowego hasła na adres ${email}.`, { exact: false })).toBeVisible()
    await shot(page, '03b-reset-check-inbox')

    const mail = await waitForMail(email, SUBJECT_RESET)
    expect(mail.html).toContain('&gt; RESET HASŁA')
    expect(mail.html).toContain('Jeśli to nie Ty, zignoruj tę wiadomość — hasło się nie zmieni.')
    await shotMail(page, mail.id, '11-mail-reset')

    await page.goto(linkFrom(mail.html, baseURL!))
    await expect(page).toHaveURL(/\/konto\/nowe-haslo$/)
    await expect(page.getByRole('heading', { name: 'Ustaw nowe hasło' })).toBeVisible()
    await shot(page, '04-new-password')
    const pw = page.locator('input[type=password]')
    await pw.nth(0).fill('Nowe-Haslo-456')
    await pw.nth(1).fill('Nowe-Haslo-456')
    await page.getByRole('button', { name: 'ZAPISZ HASŁO' }).click()
    await expect(page).toHaveURL(/\/konto\?haslo=zmienione$/)
    await expect(page.locator('main [role=status]')).toHaveText('Hasło zostało zmienione')
    await shot(page, '04b-password-changed')

    await page.getByRole('button', { name: '[ WYLOGUJ ]' }).click()
    await signIn(page, email, 'Stare-Haslo-123')
    await expect(page.locator('main [role=alert]')).toHaveText('Nieprawidłowy email lub hasło')
    await signIn(page, email, 'Nowe-Haslo-456')
    await expect(page).toHaveURL(/\/konto$/)
  })
})

test.describe('return path', () => {
  test('signed out on /konto/zamowienia → sign-in → back on /konto/zamowienia', async ({ page }) => {
    await page.goto('/konto/zamowienia')
    await expect(page).toHaveURL(/\/konto\/login\?next=%2Fkonto%2Fzamowienia$/)
    await signIn(page, SEED_A.email, SEED_PASSWORD)
    await expect(page).toHaveURL(/\/konto\/zamowienia$/)
  })

  for (const evil of ['//evil.example', 'https://evil.example', '/\\evil.example', '@evil.example', '/konto/../evil']) {
    test(`next=${evil} on the sign-in page is ignored → /konto`, async ({ page }) => {
      await page.goto(`/konto/login?next=${encodeURIComponent(evil)}`)
      await signIn(page, SEED_A.email, SEED_PASSWORD)
      await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/konto$/)
    })
  }

  test('the e-mail link callback ignores an outside next (→ /konto on the shop)', async ({ page, request, baseURL }) => {
    const email = uniqueEmail('redirect')
    await page.goto('/konto/rejestracja')
    await fillSignUp(page, email, 'Nowe-Haslo-123')
    const mail = await waitForMail(email, SUBJECT_CONFIRM)
    const link = new URL(linkFrom(mail.html, baseURL!))
    link.searchParams.set('next', '@evil.example')
    const res = await request.get(link.toString(), { maxRedirects: 0 })
    expect(res.status()).toBe(307)
    expect(res.headers()['location']).toBe(`${baseURL}/konto`)
  })

  test('safeNext accepts only paths inside /konto', () => {
    for (const ok of ['/konto', '/konto/zamowienia', '/konto/zamowienia/a3191001-0000-4000-8000-000000000001', '/konto/nowe-haslo']) {
      expect(safeNext(ok)).toBe(ok)
    }
    for (const bad of [null, '', '//evil.example', '/\\evil.example', 'https://evil.example', '@evil.example',
      '.evil.example', '/konto/../x', '/konto?x=1', '/konto#x', '/sklep', '/konto%2F%2Fevil', '/kontoevil']) {
      expect(safeNext(bad)).toBe('/konto')
    }
  })
})

test.describe('same message for every address (tj 2026-12-21)', () => {
  test('sign-up with an address that already has an account: same screen, no e-mail sent', async ({ page }) => {
    const before = (await messagesTo(SEED_B.email)).length
    await page.goto('/konto/rejestracja')
    await fillSignUp(page, SEED_B.email, 'Inne-Haslo-123')
    await expect(page.getByRole('heading', { name: 'Sprawdź email' })).toBeVisible()
    await expect(page.getByText(`Wysłaliśmy link aktywacyjny na adres ${SEED_B.email}.`, { exact: false })).toBeVisible()
    await page.waitForTimeout(3000)
    expect((await messagesTo(SEED_B.email)).length).toBe(before)
  })

  test('"Nie pamiętam hasła" for an address without an account: same screen, no e-mail sent', async ({ page }) => {
    const nobody = uniqueEmail('nobody')
    await page.goto('/konto/nie-pamietam-hasla')
    await emailField(page).fill(nobody)
    await page.getByRole('button', { name: 'WYŚLIJ LINK' }).click()
    await expect(page.getByRole('heading', { name: 'Sprawdź email' })).toBeVisible()
    await expect(page.getByText(`Wysłaliśmy link do ustawienia nowego hasła na adres ${nobody}.`, { exact: false })).toBeVisible()
    await page.waitForTimeout(3000)
    expect(await messagesTo(nobody)).toHaveLength(0)
  })
})

test.describe('links from e-mails', () => {
  test('already used activation link → Polish message; "send again" for a confirmed account sends nothing new', async ({ page, baseURL }) => {
    const email = uniqueEmail('used')
    await page.goto('/konto/rejestracja')
    await fillSignUp(page, email, 'Nowe-Haslo-123')
    const mail = await waitForMail(email, SUBJECT_CONFIRM)
    const link = linkFrom(mail.html, baseURL!)
    await page.goto(link)
    await expect(page).toHaveURL(/\/konto$/)

    await page.goto(link) // second use
    await expect(page).toHaveURL(/\/konto\/link-wygasl\?rodzaj=aktywacja$/)
    await expect(page.getByRole('heading', { name: 'Link wygasł lub został już użyty' })).toBeVisible()
    await shot(page, '05-link-used')
    await emailField(page).fill(email)
    await page.waitForTimeout(SEND_INTERVAL_MS)
    await page.getByRole('button', { name: 'WYŚLIJ PONOWNIE' }).click()
    await expect(page.locator('main [role=status]')).toHaveText(`Wysłaliśmy link aktywacyjny na adres ${email}.`)
  })

  test('tampered activation link → Polish message → "send again" delivers a link that works', async ({ page, baseURL }) => {
    const email = uniqueEmail('tampered')
    await page.goto('/konto/rejestracja')
    await fillSignUp(page, email, 'Nowe-Haslo-123')
    const mail = await waitForMail(email, SUBJECT_CONFIRM)
    const link = new URL(linkFrom(mail.html, baseURL!))
    link.searchParams.set('token_hash', link.searchParams.get('token_hash')!.slice(0, -4) + 'beef')

    const res = await page.goto(link.toString())
    expect(res?.status()).toBe(200)
    await expect(page).toHaveURL(/\/konto\/link-wygasl\?rodzaj=aktywacja$/)
    await expect(page.getByRole('heading', { name: 'Link wygasł lub został już użyty' })).toBeVisible()
    await emailField(page).fill(email)
    await page.waitForTimeout(SEND_INTERVAL_MS)
    await page.getByRole('button', { name: 'WYŚLIJ PONOWNIE' }).click()
    await expect(page.locator('main [role=status]')).toHaveText(`Wysłaliśmy link aktywacyjny na adres ${email}.`)
    await shot(page, '05b-link-tampered-sent-again')

    const fresh = await waitForMail(email, SUBJECT_CONFIRM, 2)
    await page.goto(linkFrom(fresh.html, baseURL!))
    await expect(page).toHaveURL(/\/konto$/)
  })

  test('tampered reset link → Polish message → "send again" sends a new reset e-mail', async ({ page, baseURL }) => {
    const email = uniqueEmail('tampered-reset')
    await signUpConfirmed(page, baseURL!, email, 'Stare-Haslo-123')
    await page.getByRole('button', { name: '[ WYLOGUJ ]' }).click()
    await expect(page).toHaveURL(/\/konto\/login$/)
    await page.goto('/konto/nie-pamietam-hasla')
    await emailField(page).fill(email)
    await page.getByRole('button', { name: 'WYŚLIJ LINK' }).click()
    const mail = await waitForMail(email, SUBJECT_RESET)
    const link = new URL(linkFrom(mail.html, baseURL!))
    link.searchParams.set('token_hash', 'zmieniony')

    await page.goto(link.toString())
    await expect(page).toHaveURL(/\/konto\/link-wygasl\?rodzaj=haslo$/)
    await expect(page.getByText('Podaj adres e-mail konta, a wyślemy nowy link do ustawienia hasła.')).toBeVisible()
    await emailField(page).fill(email)
    await page.waitForTimeout(SEND_INTERVAL_MS)
    await page.getByRole('button', { name: 'WYŚLIJ PONOWNIE' }).click()
    await expect(page.locator('main [role=status]')).toHaveText(`Wysłaliśmy link do ustawienia nowego hasła na adres ${email}.`)
    await waitForMail(email, SUBJECT_RESET, 2)
  })
})

test('templates build the link from the Site URL and go to /auth/callback with a token hash', () => {
  for (const [file, type, next] of [['confirmation', 'email', '/konto'], ['recovery', 'recovery', '/konto/nowe-haslo']]) {
    const html = readFileSync(`supabase/templates/${file}.html`, 'utf8')
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])
    expect(hrefs).toHaveLength(2) // VML (Outlook) + regular button
    for (const h of hrefs) {
      expect(h).toBe(`{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=${type}&amp;next=${next}`)
    }
  }
})
