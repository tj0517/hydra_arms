/**
 * Order e-mail templates — readability, escaping and edge cases (HA-3.12)
 *
 * Renders templates.ts directly (child process), so it needs no database. Red proof:
 * the pre-HA-3.12 templates fail the size and contrast test (10–11 px text, rgba green on black).
 */
import { test, expect } from '@playwright/test'
import {
  horizontalOverflow, measureText, renderEmails, sampleOrder, SITE, tooFaint, tooSmall, visibleText,
} from './emailHtml'

const KINDS = ['received', 'payment'] as const
const NUMBER = 'ABCDEF12'
const SENTENCE = {
  received: `Mamy Twoje zamówienie ${NUMBER}. Zaczniemy je realizować, gdy dotrze płatność.`,
  payment: `Dziękujemy, dostaliśmy Twoją płatność za zamówienie ${NUMBER}.`,
}
const ACCOUNT = 'Jeśli założysz konto na ten sam adres e-mail, zobaczysz w nim wszystkie swoje zamówienia.'

for (const kind of KINDS) {
  test.describe(`order e-mail: ${kind}`, () => {
    test('text is at least 12 px with contrast of at least 4.5:1', async ({ page }) => {
      await page.setContent(renderEmails([sampleOrder()])[0][kind].html)
      const measured = await measureText(page)
      expect(measured.length).toBeGreaterThan(15)
      expect(tooSmall(measured)).toEqual([])
      expect(tooFaint(measured)).toEqual([])
    })

    test('order number, products, delivery and charged total; subject unchanged', async ({ page }) => {
      const { subject, html } = renderEmails([sampleOrder()])[0][kind]
      expect(subject).toBe(kind === 'received'
        ? `[ HYDRA ARMS ] Zamówienie ${NUMBER} przyjęte — czeka na płatność`
        : `[ HYDRA ARMS ] Płatność za zamówienie ${NUMBER} przyjęta`)
      await page.setContent(html)
      const text = await visibleText(page)
      for (const part of [
        kind === 'received' ? 'hydra-arms:~/zamowienie' : 'hydra-arms:~/platnosc',
        kind === 'received' ? '> CZEKA NA PŁATNOŚĆ' : '> OPŁACONE',
        SENTENCE[kind],
        'Latarka testowa X1 2 × 1,52 PLN 3,04 PLN',
        'Plecak testowy 30 l 1 × 1233,00 PLN 1233,00 PLN',
        'Dostawa: InPost Paczkomat, KRA01M 16,99 PLN',
        'Razem 1253,03 PLN',
        'Odbiorca: Zenobia Przykładowa',
        `Przycisk działa 30 dni i nie wymaga logowania. ${ACCOUNT}`,
        'FIRMA TESTOWA SP. Z O.O.',
      ]) expect(text).toContain(part)
      await expect(page.locator('h1')).toHaveText(kind === 'received' ? 'Zamówienie przyjęte' : 'Płatność potwierdzona')
      expect(await page.locator('[data-preview]').textContent()).toBe(SENTENCE[kind])
      await expect(page.locator('[data-preview]')).toBeHidden()
    })

    test('button opens the signed link and the raw link is not shown', async ({ page }) => {
      const order = sampleOrder()
      await page.setContent(renderEmails([order])[0][kind].html)
      await expect(page.getByRole('link', { name: 'Zobacz zamówienie' })).toHaveAttribute('href', order.statusUrl!)
      await expect(page.getByRole('link', { name: 'założysz konto' })).toHaveAttribute('href', `${SITE}/konto/zamowienia`)
      expect(await visibleText(page)).not.toContain('http')
    })

    test('product name, customer name and delivery code are escaped', async ({ page }) => {
      const evil = (id: string) => `<script>window.${id}=1</script>`
      const { html } = renderEmails([sampleOrder({
        items: [{ name: evil('product'), quantity: 1, unitPrice: 1 }],
        firstName: evil('first'), lastName: evil('last'), deliveryPointId: evil('point'),
      })])[0][kind]
      expect(html).not.toContain('<script')
      await page.setContent(html)
      const text = await visibleText(page)
      for (const id of ['product', 'first', 'last', 'point']) expect(text).toContain(evil(id))
    })

    test('edge cases keep working', async ({ page }) => {
      const [noLink, oldNoMethod, oldNoCost, pickup, noName] = renderEmails([
        sampleOrder({ statusUrl: null }),
        sampleOrder({ shippingMethod: null, shippingCost: null, deliveryPointId: null }),
        sampleOrder({ shippingCost: null }),
        sampleOrder({ fulfillmentRoute: 'pickup', shippingMethod: 'pickup', shippingCost: 0, deliveryPointId: null }),
        sampleOrder({ firstName: '', lastName: '' }),
      ])
      const load = async (html: string) => { await page.setContent(html); return visibleText(page) }

      // No status link → no button (in the Outlook copy either) and no sentence about it.
      const noLinkText = await load(noLink[kind].html)
      expect(noLink[kind].html).not.toContain('Zobacz zamówienie')
      expect(noLinkText).not.toContain('Przycisk działa')
      expect(noLinkText).toContain(ACCOUNT)

      // Orders from before migration 018 → total only.
      for (const old of [oldNoMethod, oldNoCost]) {
        const text = await load(old[kind].html)
        expect(text).not.toContain('Dostawa')
        expect(text).toContain('Razem 1253,03 PLN')
      }

      expect(await load(pickup[kind].html)).toContain('Dostawa: Odbiór osobisty w siedzibie HYDRA ARMS 0,00 PLN')
      expect(await load(noName[kind].html)).not.toContain('Odbiorca')

      // No SITE_URL → the account sentence stays, without any link.
      const noSite = renderEmails([sampleOrder({ statusUrl: null })], '')[0][kind].html
      expect(noSite).not.toContain('href=')
      expect(await load(noSite)).toContain(ACCOUNT)
    })

    test('no horizontal scroll at 375 px with 10 products and 120-character names', async ({ page }) => {
      const words = 'Bardzo długa nazwa produktu testowego '.repeat(4).slice(0, 120)
      const items = Array.from({ length: 10 }, (_, i) => ({
        name: i % 2 ? 'X'.repeat(120) : words, quantity: 12, unitPrice: 12345.67,
      }))
      await page.setViewportSize({ width: 375, height: 800 })
      await page.setContent(renderEmails([sampleOrder({ items, total: 1481497.39 })])[0][kind].html)
      expect(await horizontalOverflow(page)).toBe(0)
    })

    test('self-contained: no external CSS, fonts, images or scripts', () => {
      const { html } = renderEmails([sampleOrder()])[0][kind]
      expect(html).not.toMatch(/<(link|style|img|script|iframe)\b|url\(|@import|\ssrc=/i)
      expect(html).toContain('<meta name="color-scheme" content="dark">')
      expect(html).toMatch(/<body bgcolor="#060806"/)
    })
  })
}
