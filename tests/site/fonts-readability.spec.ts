/**
 * HA-3.18 — fonts (deferred HA-3.11) and readability (audit 20): Outfit / JetBrains Mono reach
 * the elements; contact form labels have contrast ≥ 4.5:1 and stay visible after typing; the
 * disabled "Wyślij zgłoszenie" says why. Screenshots go to .playwright-mcp/.
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import * as path from 'path'
import { SHOTS, giveConsent, waitLoader } from './helpers'

test.beforeEach(async ({ page }) => { await giveConsent(page) })

/** WCAG contrast of an element's text against the backgrounds behind it (alpha composited). */
async function contrast(l: Locator) {
  return l.evaluate((el) => {
    // Any CSS colour (rgb, oklab, color-mix …) → rgba via a 1×1 canvas.
    const cv = document.createElement('canvas'); cv.width = cv.height = 1
    const cx = cv.getContext('2d', { willReadFrequently: true })!
    const parse = (c: string) => {
      cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1)
      const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]
    }
    const over = (top: number[], bot: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1)
    let bg = [0, 0, 0, 0]; const layers: number[][] = []
    for (let x: Element | null = el; x; x = x.parentElement) {
      const c = parse(getComputedStyle(x).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break
    }
    bg = parse(getComputedStyle(document.body).backgroundColor)
    for (const c of layers.reverse()) bg = over(c, bg)
    const s = getComputedStyle(el)
    const fg = over(parse(s.color).map((v, i) => (i === 3 ? v * +s.opacity : v)), bg)
    const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
    const [a, b] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return { ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, fg: fg.slice(0, 3).map(Math.round), bg: bg.slice(0, 3).map(Math.round), size: s.fontSize }
  })
}

async function fontOf(page: Page, sel: string) {
  return page.locator(sel).first().evaluate((e) => getComputedStyle(e).fontFamily)
}

test('Outfit and JetBrains Mono reach heading, body text and mono labels', async ({ page }) => {
  await page.goto('/kontakt')
  await waitLoader(page)
  const h1 = await fontOf(page, 'h1')
  const mono = await page.getByText('$ hydra --wyslij-wiadomosc --allow-attachments').evaluate((e) => getComputedStyle(e).fontFamily)
  // Body text: the "about" paragraph on the home page (code default, no Sanity locally).
  await page.goto('/')
  await waitLoader(page)
  const body = await page.getByText(/^Realizujemy krytyczne projekty/).first().evaluate((e) => getComputedStyle(e).fontFamily)
  const loaded = await page.evaluate(async () => { await document.fonts.ready; return [document.fonts.check('16px Outfit'), document.fonts.check('16px "JetBrains Mono"')] })
  console.log('font-family h1:', h1, '| body p:', body, '| mono label:', mono, '| fonts.check Outfit/JBM:', loaded)
  expect(h1).toMatch(/^Outfit\b/)
  expect(body).toMatch(/^Outfit\b/)
  expect(mono).toMatch(/^"?JetBrains Mono"?\b/)
  expect(loaded).toEqual([true, true])
})

test('contact form: label contrast ≥ 4.5:1, labels stay after typing, disabled submit says why', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/kontakt')
  await waitLoader(page)
  const form = page.locator('form').first()
  await form.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2000)
  const labels = ['IMIĘ I NAZWISKO', 'ADRES EMAIL', 'TELEFON (OPCJONALNIE)', 'DZIAŁ / DEPARTAMENT', 'TYTUŁ / TEMAT', 'TREŚĆ WIADOMOŚCI']
  for (const name of labels) {
    const c = await contrast(form.locator('label', { hasText: name }).first())
    console.log(`label "${name}": contrast ${c.ratio}:1 fg ${c.fg} bg ${c.bg} size ${c.size}`)
    expect(c.ratio, name).toBeGreaterThanOrEqual(4.5)
  }
  const consentText = await contrast(form.getByText(/Zapoznałem\/am się/))
  const hint = page.getByTestId('kontakt-consent-hint')
  const hintC = await contrast(hint)
  console.log(`consent text: ${consentText.ratio}:1 size ${consentText.size} | hint: ${hintC.ratio}:1`)
  expect(consentText.ratio).toBeGreaterThanOrEqual(4.5)
  expect(hintC.ratio).toBeGreaterThanOrEqual(4.5)
  await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-form-empty-1440.png') })

  await page.getByLabel('IMIĘ I NAZWISKO').fill('Jan Testowy')
  await page.getByLabel('ADRES EMAIL').fill('jan@example.com')
  await page.getByLabel('TYTUŁ / TEMAT').fill('Zapytanie')
  await page.getByLabel('TREŚĆ WIADOMOŚCI').fill('Treść testowa')
  await expect(form.locator('label', { hasText: 'IMIĘ I NAZWISKO' })).toBeVisible()
  await expect(form.locator('label', { hasText: 'TREŚĆ WIADOMOŚCI' })).toBeVisible()
  const submit = page.getByRole('button', { name: 'WYŚLIJ ZGŁOSZENIE' })
  await expect(submit).toBeDisabled()
  await expect(hint).toHaveText('Zaznacz zgodę RODO powyżej, aby wysłać zgłoszenie.')
  await expect(submit).toHaveAccessibleDescription(/Zaznacz zgodę RODO/)
  await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-form-typed-disabled-1440.png') })
  await submit.scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-form-submit-disabled-1440.png') })
  // Nothing is sent: the test never ticks consent.
})

for (const w of [375, 1440]) {
  test(`screenshots at ${w} px: home, kontakt, uslugi, sklep, footer bottom row`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 })
    for (const [n, u] of [['home', '/'], ['kontakt', '/kontakt'], ['uslugi', '/uslugi'], ['sklep', '/sklep'], ['produkt', '/sklep/309001']]) {
      await page.goto(u)
      await waitLoader(page)
      await page.waitForTimeout(2000)
      await page.screenshot({ path: path.join(SHOTS, `ha-3.18-${n}-${w}.png`) })
    }
    const bottom = page.getByText('[ REALIZACJA ... ]')
    await bottom.scrollIntoViewIfNeeded()
    await page.waitForTimeout(2000)
    await page.screenshot({ path: path.join(SHOTS, `ha-3.18-footer-${w}.png`) })
  })
}
