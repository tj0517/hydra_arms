/** Rendering and measuring helpers for the order e-mail template tests (HA-3.12). No DB, no dev server. */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { OrderEmailData } from '../../../src/lib/email/templates'

export interface RenderedEmail { subject: string; html: string }
export interface RenderedPair { received: RenderedEmail; payment: RenderedEmail }

export const SITE = 'https://shop.example.test'

/** Made-up customer and order. */
export function sampleOrder(overrides: Partial<OrderEmailData> = {}): OrderEmailData {
  return {
    orderId: 'abcdef12-0000-4000-8000-000000000001',
    total: 1253.03,
    fulfillmentRoute: 'own',
    shippingMethod: 'inpost_locker',
    shippingCost: 16.99,
    deliveryPointId: 'KRA01M',
    firstName: 'Zenobia',
    lastName: 'Przykładowa',
    email: 'zenobia@example.com',
    items: [
      { name: 'Latarka testowa X1', quantity: 2, unitPrice: 1.52 },
      { name: 'Plecak testowy 30 l', quantity: 1, unitPrice: 1233 },
    ],
    company: {
      name: 'FIRMA TESTOWA SP. Z O.O.', nip: '1111111111', regon: '222222222',
      krs: '0000333333', address: 'ul. Testowa 1, 30-001 Kraków',
    },
    statusUrl: `${SITE}/sklep/status/abcdef12-0000-4000-8000-000000000001?t=1800000000.${'a'.repeat(64)}`,
    ...overrides,
  }
}

export function renderEmails(orders: OrderEmailData[], siteUrl: string = SITE): RenderedPair[] {
  const out = execFileSync(
    process.execPath,
    ['--conditions=react-server', '--import', 'tsx', join('tests', 'shop', 'email', 'renderOrderEmails.ts')],
    { input: JSON.stringify(orders), env: { ...process.env, NODE_OPTIONS: '', SITE_URL: siteUrl }, encoding: 'utf8' },
  )
  return JSON.parse(out) as RenderedPair[]
}

export interface TextMeasure { text: string; fontSize: number; contrast: number }

/** Font size and WCAG contrast (alpha composited over all ancestors) of every visible text node. */
export function measureText(page: Page): Promise<TextMeasure[]> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number]
    const parse = (c: string): Rgba => {
      const n = (c.match(/[\d.]+/g) ?? []).map(Number)
      return [n[0], n[1], n[2], n[3] ?? 1]
    }
    const over = (top: Rgba, under: Rgba): Rgba =>
      [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba
    const luminance = (c: Rgba) => {
      const [r, g, b] = c.slice(0, 3).map(v => {
        const s = v / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const result: { text: string; fontSize: number; contrast: number }[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = (walker.currentNode.textContent ?? '').trim()
      const el = walker.currentNode.parentElement!
      if (!text || el.getClientRects().length === 0) continue
      const chain: Element[] = []
      for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e)
      const bg = chain.reduce<Rgba>((acc, e) => over(parse(getComputedStyle(e).backgroundColor), acc), [255, 255, 255, 1])
      const style = getComputedStyle(el)
      const [a, b] = [luminance(over(parse(style.color), bg)), luminance(bg)]
      result.push({
        text: text.slice(0, 60),
        fontSize: parseFloat(style.fontSize),
        contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      })
    }
    return result
  })
}

export const tooSmall = (m: TextMeasure[]) => m.filter(t => t.fontSize < 12)
export const tooFaint = (m: TextMeasure[]) => m.filter(t => t.contrast < 4.5)

/** Visible text with every kind of whitespace collapsed to one space. */
export async function visibleText(page: Page): Promise<string> {
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim()
}

/** Pixels by which the page is wider than the viewport. */
export function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}
