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
});
