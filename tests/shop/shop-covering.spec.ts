/**
 * HA-3.16 — the test-mode banner and the „Koszyk” button cover nothing in the shop
 * (audit HA-3.13 points 9 and 22; deferred from HA-3.11).
 *
 * Measured, not compared as images: bounding boxes of the two fixed elements against
 *   - every piece of text, field and button of the page (product names, the order button, the
 *     last footer lines…): each must have a scroll position where neither fixed element is on it
 *     (the HA-3.11 method, here for the listing, a category, a product page and the checkout);
 *   - the buttons of the open „Filtry” and „Sortuj” sheets („Pokaż N wyników”) against the banner;
 *   - the right edge of „Koszyk” against the page frame (.lines-grid), phone to desktop.
 *
 * The real banner is switched on with the dev-only header `x-ha-shop-fixture: test-mode-banner`.
 * Each measurement prints one line; screenshots go to .playwright-mcp/ha-3.16/.
 * Run: HYDRA_TEST_PORT=3401 npx playwright test tests/shop/shop-covering.spec.ts
 */
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'

const SHOT_DIR = '.playwright-mcp/ha-3.16'
const TEST_MODE = { 'x-ha-shop-fixture': 'test-mode-banner' }
/** Real phone sizes — the short ones leave the least room above the banner. */
const PHONES = [[320, 568], [360, 640], [375, 667], [390, 844], [414, 896]] as const
const CATEGORY = 2003 // „Plecaki i torby”
const PRODUCT = 302002 // „Plecak taktyczny 40L Multicam” — has a „Więcej z kategorii” grid
const PAGES = [
  ['listing', '/sklep'],
  ['category', `/sklep?cat=${CATEGORY}`],
  ['product', `/sklep/${PRODUCT}`],
  ['checkout', '/sklep/zamowienie'],
] as const

type ApiProduct = { id: number; product_type: string }

test.beforeEach(async ({ context, request }) => {
  let product: ApiProduct | undefined
  await expect(async () => {
    const json = await (await request.get('/api/shop/products?in_stock=true')).json()
    product = (json.products as ApiProduct[]).find(p => p.product_type === 'standard')
    expect(product).toBeTruthy()
  }).toPass({ timeout: 30_000 })
  await context.addInitScript(cart => {
    localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }))
    localStorage.setItem('hydra-cart', JSON.stringify(cart))
  }, [{ product, quantity: 2 }])
})

async function open(page: Page, path: string, width: number, height: number, banner = true) {
  if (banner) await page.setExtraHTTPHeaders(TEST_MODE)
  await page.setViewportSize({ width, height })
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await page.getByTestId('cart-trigger').waitFor({ timeout: 30_000 })
  if (path === '/sklep/zamowienie') await page.getByTestId('place-order').waitFor({ timeout: 30_000 })
  else await page.getByTestId('product-card').first().waitFor({ timeout: 30_000 })
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null)
  // Measure a settled page: web fonts in, then the page height unchanged for half a second
  // (images, entrance animations and the listing itself still move things right after load).
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  let pageHeight = -1
  await expect.poll(async () => {
    const before = pageHeight
    pageHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    return pageHeight === before
  }, { intervals: [500], timeout: 20_000 }).toBe(true)
}

/**
 * Scrolls the page top to bottom in 40 px steps. Returns what never had a position fully on
 * screen (below the header) with neither „Koszyk” nor the banner on it.
 */
const scan = (page: Page) => page.evaluate(async () => {
  const cart = document.querySelector('[data-testid="cart-trigger"]')!
  const banner = document.querySelector('[data-testid="test-mode-banner"] p')!
  const nav = document.querySelector('nav')!
  const fixedOrSticky = (el: Element) => {
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const position = getComputedStyle(n).position
      if (position === 'fixed' || position === 'sticky') return true
    }
    return false
  }
  const all = [...document.querySelectorAll('main *, footer *')].filter(el =>
    el.getClientRects().length > 0 && !el.closest('svg') && !fixedOrSticky(el) &&
    // Links are measured by the text inside them: a whole product card is one link, taller
    // than a short phone screen, so it can never be on screen in one piece.
    (el.matches('button, input, select, textarea') || (el.children.length === 0 && (el.textContent ?? '').trim() !== '')))
  // Not drawn at all (opacity 0 or hidden, on the element or above it) — e.g. the hero's
  // crosshair with „X:0000 Y:0000”, shown only under a mouse pointer.
  const transparent = (el: Element) => {
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const style = getComputedStyle(n)
      if (Number(style.opacity) === 0 || style.visibility === 'hidden') return true
    }
    return false
  }
  const transparentAtStart = new Set(all.filter(transparent))
  const left = new Set(all)
  const max = document.documentElement.scrollHeight
  for (let y = 0; y <= max; y += 40) {
    window.scrollTo({ top: y, behavior: 'instant' })
    await new Promise(requestAnimationFrame)
    const fixed = [cart, banner].map(f => f.getBoundingClientRect())
    const top = nav.getBoundingClientRect().bottom
    for (const el of left) {
      const r = el.getBoundingClientRect()
      const inView = r.top >= top && r.bottom <= window.innerHeight
      const covered = fixed.some(f => r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top)
      if (inView && !covered) left.delete(el)
    }
  }
  // Product cards fade in when first scrolled to and are drawn by now. What was transparent
  // before the scroll and still is after it was never shown, so nothing covered it.
  const neverShown = [...left].filter(el => transparentAtStart.has(el) && transparent(el))
  for (const el of neverShown) left.delete(el)
  const describe = (el: Element) => `${el.tagName} "${(el.textContent ?? (el as HTMLInputElement).value ?? '').trim().slice(0, 50)}"`
  const footerLeaves = all.filter(el => el.closest('footer'))
  return {
    checked: all.length,
    neverShown: neverShown.map(describe),
    neverClear: [...left].map(describe),
    names: all.filter(el => el.matches('[data-testid="product-card"] h3, [data-testid="product-card"] h3 *, [data-testid="checkout-line-name"]')).length,
    lastFooterLine: footerLeaves.length ? describe(footerLeaves[footerLeaves.length - 1]) : null,
    banner: Math.round(banner.getBoundingClientRect().height),
    cart: Math.round(cart.getBoundingClientRect().height),
  }
})

test.describe('HA-3.16 — nothing is left under the banner or „Koszyk”', () => {
  for (const [width, height] of PHONES) {
    test(`${width}×${height}: listing, category, product page and checkout can all be scrolled clear`, async ({ page }) => {
      test.setTimeout(180_000)
      for (const [name, path] of PAGES) {
        await open(page, path, width, height)
        const result = await scan(page)
        console.log(`[covering] ${width}x${height} ${name.padEnd(8)} checked=${String(result.checked).padStart(3)} names=${String(result.names).padStart(2)} ` +
          `never-clear=${result.neverClear.length} banner=${result.banner}px koszyk=${result.cart}px last-footer-line=${result.lastFooterLine}` +
          (result.neverClear.length ? ` → ${result.neverClear.join(' | ')}` : '') +
          (result.neverShown.length ? ` (never drawn, not counted: ${result.neverShown.join(' | ')})` : ''))
        expect(result.checked, `${name}: something was measured`).toBeGreaterThan(20)
        expect(result.names, `${name}: product names were measured`).toBeGreaterThan(0)
        expect(result.lastFooterLine, `${name}: the footer was measured`).not.toBeNull()
        expect(result.neverClear, `${name} at ${width}×${height}`).toEqual([])

        if (name === 'checkout') {
          // the order button itself: scrolled to, it is clear of both fixed elements
          const order = page.getByTestId('place-order')
          await order.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
          const box = (await order.boundingBox())!
          for (const fixedId of ['cart-trigger', 'test-mode-banner']) {
            const f = (await (fixedId === 'test-mode-banner' ? page.getByTestId(fixedId).locator('p') : page.getByTestId(fixedId)).boundingBox())!
            const apart = box.y + box.height <= f.y || f.y + f.height <= box.y || box.x + box.width <= f.x || f.x + f.width <= box.x
            expect(apart, `„Złóż zamówienie” clear of ${fixedId} at ${width}`).toBe(true)
          }
          if (width === 375) await page.screenshot({ path: `${SHOT_DIR}/covering-checkout-order-button-375.png` })
        }
        if (width === 375 || width === 320) {
          await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
          await page.waitForTimeout(500)
          await page.screenshot({ path: `${SHOT_DIR}/covering-${name}-bottom-${width}.png` })
        }
      }
    })

    test(`${width}×${height}: „Pokaż N wyników” and the sort options stay above the banner`, async ({ page }) => {
      test.setTimeout(120_000)
      for (const [name, path] of PAGES.slice(0, 2)) {
        await open(page, path, width, height)
        const bar = page.getByTestId('mobile-filter-bar')
        for (const [button, sheetId] of [['Filtry', 'mobile-filter-sheet'], ['Sortuj', 'mobile-sort-sheet']] as const) {
          const sheet = page.getByTestId(sheetId)
          await expect(async () => {
            await bar.getByRole('button', { name: button }).click({ timeout: 2000 })
            await expect(sheet).toBeVisible({ timeout: 1500 })
          }).toPass({ timeout: 30_000 })
          const measured = await sheet.evaluate(el => {
            const banner = document.querySelector('[data-testid="test-mode-banner"] p')!.getBoundingClientRect()
            const cart = document.querySelector('[data-testid="cart-trigger"]')!.getBoundingClientRect()
            type Box = { left: number; right: number; top: number; bottom: number }
            // What is really painted of an element: its box cut to every scrolling ancestor
            // (a row scrolled out of the sheet's list still has a box, but nothing is drawn).
            const painted = (n: Element): Box | null => {
              const r = n.getBoundingClientRect()
              const box = { left: r.left, right: r.right, top: Math.max(r.top, 0), bottom: Math.min(r.bottom, innerHeight) }
              for (let a = n.parentElement; a && a !== el.parentElement; a = a.parentElement) {
                if (getComputedStyle(a).overflowY === 'visible') continue
                const c = a.getBoundingClientRect()
                box.top = Math.max(box.top, c.top); box.bottom = Math.min(box.bottom, c.bottom)
                box.left = Math.max(box.left, c.left); box.right = Math.min(box.right, c.right)
              }
              return box.bottom - box.top > 0.5 && box.right - box.left > 0.5 ? box : null
            }
            const hit = (r: Box, f: DOMRect) => r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top
            const scrollers = [...el.querySelectorAll('*')].filter(n => n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY))
            const underBanner = new Set<string>()
            let controls = 0
            // with the sheet's lists at the top and scrolled to the end
            for (const toEnd of [false, true]) {
              for (const scroller of scrollers) scroller.scrollTop = toEnd ? scroller.scrollHeight : 0
              const onScreen = [...el.querySelectorAll('button, input, a, label')].map(n => [n, painted(n)] as const).filter(([, box]) => box !== null)
              controls = Math.max(controls, onScreen.length)
              for (const [n, box] of onScreen) {
                if (hit(box!, banner)) underBanner.add(`${n.tagName} "${(n.textContent ?? '').trim().slice(0, 40)}"`)
              }
            }
            const show = [...el.querySelectorAll('button')].find(b => /^Pokaż \d/.test((b.textContent ?? '').trim()))
            return {
              controls,
              underBanner: [...underBanner],
              // the sheet lies over „Koszyk” (z-index), so only the banner can cover it
              sheetOverCart: Number(getComputedStyle(el.parentElement!).zIndex) > 500 && cart.width > 0,
              show: show ? { text: (show.textContent ?? '').trim(), gap: Math.round(banner.top - show.getBoundingClientRect().bottom) } : null,
            }
          })
          console.log(`[covering] ${width}x${height} ${name.padEnd(8)} sheet=${button.padEnd(6)} controls-on-screen=${String(measured.controls).padStart(2)} ` +
            `under-banner=${measured.underBanner.length}` + (measured.show ? ` "${measured.show.text}" ends ${measured.show.gap}px above the banner` : ''))
          expect(measured.controls).toBeGreaterThan(0)
          expect(measured.underBanner, `${button} sheet on ${name} at ${width}×${height}`).toEqual([])
          expect(measured.sheetOverCart).toBe(true)
          if (button === 'Filtry') {
            expect(measured.show, '„Pokaż N wyników” is there').not.toBeNull()
            expect(measured.show!.gap).toBeGreaterThanOrEqual(0)
          }
          if (name === 'listing' && (width === 375 || width === 320)) {
            await page.screenshot({ path: `${SHOT_DIR}/covering-sheet-${button.toLowerCase()}-${width}.png` })
          }
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
        }
      }
    })
  }
})

test.describe('HA-3.16 — „Koszyk” stays inside the page frame', () => {
  for (const banner of [true, false]) {
    test(`right edge never past the frame line, 320–1920 px, banner ${banner ? 'on' : 'off'}`, async ({ page }) => {
      test.setTimeout(120_000)
      await open(page, '/sklep', 1440, 900, banner)
      for (const path of ['/sklep', `/sklep/${PRODUCT}`, '/sklep/zamowienie']) {
        if (path !== '/sklep') await open(page, path, 1440, 900, banner)
        for (const width of [320, 360, 375, 390, 414, 768, 1023, 1024, 1068, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 })
          await page.waitForTimeout(300) // the button's own 200 ms transition, when the width crosses 1024 px
          const edges = await page.evaluate(() => {
            const frame = document.querySelector('.lines-grid')!.getBoundingClientRect()
            const cart = document.querySelector('[data-testid="cart-trigger"]')!.getBoundingClientRect()
            return { frameRight: Math.round(frame.right), cartRight: Math.round(cart.right), cartLeft: Math.round(cart.left), frameLeft: Math.round(frame.left) }
          })
          if (path === '/sklep') {
            console.log(`[covering] koszyk banner=${banner ? 'on ' : 'off'} ${String(width).padStart(4)}px frame-right=${edges.frameRight} koszyk-right=${edges.cartRight}`)
          }
          expect(edges.cartRight, `${path} at ${width}`).toBeLessThanOrEqual(edges.frameRight)
          expect(edges.cartLeft, `${path} at ${width}`).toBeGreaterThanOrEqual(edges.frameLeft)
        }
        if (path === '/sklep' && banner) {
          await page.setViewportSize({ width: 1440, height: 900 })
          await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
          await page.waitForTimeout(500)
          await page.screenshot({ path: `${SHOT_DIR}/covering-koszyk-frame-1440.png` })
        }
      }
    })
  }
})
