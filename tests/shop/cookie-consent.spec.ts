/**
 * HA-3.20 — cookie window: only "Niezbędne" is on until the visitor turns on the rest.
 * Here and not in tests/site, because CI runs tests/shop only.
 */
import { test, expect, type Page } from '@playwright/test';

const KEY = 'hydra_cookie_consent';
const NECESSARY_ONLY = { necessary: true, analytics: false, marketing: false };

const stored = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
const toggle = (page: Page, name: string) => page.getByRole('button', { name: `Przełącz ${name}`, exact: true });

/** On = the knob rests in the right half of the switch, as the visitor sees it. */
const isOn = (page: Page, name: string) => toggle(page, name).evaluate(el => {
  const box = el.getBoundingClientRect();
  const knob = el.lastElementChild!.getBoundingClientRect();
  return knob.left + knob.width / 2 > box.left + box.width / 2;
});

async function firstVisit(page: Page) {
  await page.goto('/sklep');
  const banner = page.locator('.cookies-banner');
  await expect(banner).toBeVisible({ timeout: 15_000 });
  expect(await stored(page)).toBeNull();
  expect([await isOn(page, 'NIEZBĘDNE'), await isOn(page, 'ANALITYCZNE'), await isOn(page, 'MARKETINGOWE')]).toEqual([true, false, false]);
  return banner;
}

test.describe('cookie consent', () => {
  for (const [button, expected] of [
    ['ZAPISZ WYBÓR', NECESSARY_ONLY],
    ['TYLKO NIEZBĘDNE', NECESSARY_ONLY],
    ['AKCEPTUJ WSZYSTKIE', { necessary: true, analytics: true, marketing: true }],
  ] as const) {
    test(`first visit: optional switches are off; "${button}" with untouched switches`, async ({ page }) => {
      const banner = await firstVisit(page);
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(banner).toBeHidden();
      expect(await stored(page)).toEqual(expected);
    });
  }

  test('a switch turned on by the visitor is saved, and the saved choice is respected on the next visit', async ({ page }) => {
    const banner = await firstVisit(page);
    await toggle(page, 'ANALITYCZNE').click();
    await expect.poll(() => isOn(page, 'ANALITYCZNE')).toBe(true);
    await page.getByRole('button', { name: 'ZAPISZ WYBÓR', exact: true }).click();
    const choice = { necessary: true, analytics: true, marketing: false };
    expect(await stored(page)).toEqual(choice);

    await page.reload();
    await page.waitForTimeout(2000); // the window opens 800 ms after mount
    await expect(banner).toBeHidden();
    expect(await stored(page)).toEqual(choice);
  });

  for (const [width, height] of [[375, 667], [812, 375]]) {
    test(`${width}×${height}: the window scrolls, its top and every button can be reached`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const banner = await firstVisit(page);
      const top = banner.getByText('hydra-arms@terminal', { exact: false });
      await expect(top).toBeInViewport({ ratio: 1 });
      await page.mouse.move(width / 2, height / 2);
      for (const name of ['AKCEPTUJ WSZYSTKIE', 'ZAPISZ WYBÓR', 'TYLKO NIEZBĘDNE']) {
        await page.mouse.wheel(0, 1000); // the wheel as the visitor uses it, not a scripted scroll
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
      }
      await page.mouse.wheel(0, -1000);
      await expect(top).toBeInViewport({ ratio: 1 });
      expect((await banner.locator('> div').nth(1).boundingBox())!.y).toBeGreaterThanOrEqual(0);
    });
  }

  test.describe('footer button "Ustawienia cookies"', () => {
    const settings = (page: Page) => page.locator('footer').getByRole('button', { name: 'Ustawienia cookies' });
    const banner = (page: Page) => page.locator('.cookies-banner');
    const switches = async (page: Page) => [await isOn(page, 'NIEZBĘDNE'), await isOn(page, 'ANALITYCZNE'), await isOn(page, 'MARKETINGOWE')];

    test('opens the window with the saved choice, a new choice replaces it, no reload', async ({ page }) => {
      await firstVisit(page);
      await page.getByRole('button', { name: 'AKCEPTUJ WSZYSTKIE', exact: true }).click();
      await page.reload();
      await page.waitForTimeout(2000); // a returning visitor: the window must not open by itself
      await expect(banner(page)).toBeHidden();
      await page.evaluate(() => { (window as unknown as { sameDocument: boolean }).sameDocument = true; });

      await settings(page).click();
      await expect(banner(page)).toBeVisible();
      expect(await switches(page)).toEqual([true, true, true]);
      await toggle(page, 'ANALITYCZNE').click();
      await page.getByRole('button', { name: 'ZAPISZ WYBÓR', exact: true }).click();
      await expect(banner(page)).toBeHidden();
      expect(await stored(page)).toEqual({ necessary: true, analytics: false, marketing: true });

      // The other two buttons replace the choice as well, and the switches follow it
      for (const [button, choice] of [['TYLKO NIEZBĘDNE', NECESSARY_ONLY], ['AKCEPTUJ WSZYSTKIE', { necessary: true, analytics: true, marketing: true }]] as const) {
        await settings(page).click();
        await page.getByRole('button', { name: button, exact: true }).click();
        await expect(banner(page)).toBeHidden();
        expect(await stored(page)).toEqual(choice);
      }
      await settings(page).click();
      await expect.poll(() => switches(page)).toEqual([true, true, true]);
      expect(await page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument)).toBe(true);
    });

    test('nothing saved, or an unreadable value: only "Niezbędne" is on', async ({ page }) => {
      await firstVisit(page);
      await page.getByRole('button', { name: 'AKCEPTUJ WSZYSTKIE', exact: true }).click();
      for (const value of [null, 'not json', '{"analytics":"yes"}']) {
        await page.evaluate(([k, v]) => { if (v === null) localStorage.removeItem(k!); else localStorage.setItem(k!, v!); }, [KEY, value]);
        await settings(page).click();
        await expect(banner(page)).toBeVisible();
        await expect.poll(() => switches(page), `stored: ${value}`).toEqual([true, false, false]);
        await page.getByRole('button', { name: 'AKCEPTUJ WSZYSTKIE', exact: true }).click();
        await expect(banner(page)).toBeHidden();
      }
    });

    test('works from the keyboard and gives the focus back', async ({ page }) => {
      await firstVisit(page);
      await page.getByRole('button', { name: 'TYLKO NIEZBĘDNE', exact: true }).click();
      await page.locator('footer').getByRole('link', { name: 'Polityka cookies' }).focus();
      await page.keyboard.press('Tab');
      await expect(settings(page)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(banner(page)).toBeVisible();
      await page.keyboard.press('Tab'); // the necessary switch is disabled, so the first stop is a link in the window
      expect(await page.evaluate(() => !!document.activeElement?.closest('.cookies-banner'))).toBe(true);
      await toggle(page, 'MARKETINGOWE').focus();
      await page.keyboard.press('Space');
      await page.getByRole('button', { name: 'ZAPISZ WYBÓR', exact: true }).focus();
      await page.keyboard.press('Enter');
      await expect(banner(page)).toBeHidden();
      expect(await stored(page)).toEqual({ necessary: true, analytics: false, marketing: true });
      await expect(settings(page)).toBeFocused();
    });

    test('is in the footer of the home, shop, product, checkout and account pages', async ({ page, request }) => {
      test.setTimeout(90_000);
      const product = (await (await request.get('/api/shop/products?limit=1')).json()).products[0].id;
      await page.addInitScript(k => localStorage.setItem(k, '{"necessary":true}'), KEY);
      for (const url of ['/', '/sklep', `/sklep/${product}`, '/sklep/zamowienie', '/konto']) {
        await page.goto(url);
        await expect(settings(page), `${url} → ${page.url()}`).toHaveCount(1);
      }
    });
  });
});
