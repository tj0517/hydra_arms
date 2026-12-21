/**
 * HA-2.44 — hero slider at the very top of /sklep, in place of the video header (decision
 * tj 2026-12-02 A), rendered from the local section
 * fixture (header `x-ha-shop-fixture: hero-slider`, dev server only; Sanity read-only).
 * Fixture images: tests/shop/heroFixtureImages.ts.
 */
import { test, expect, type Page } from '@playwright/test';
import { dismissCookies, hideBanner } from './fixtures';
import { routeHeroFixtureImages } from './heroFixtureImages';

// Test-run screenshots go to .playwright-mcp/ (ignored); docs/screenshots/ha-2.44 holds HA-2.44's committed evidence (HA-3.18).
const SHOT_DIR = '.playwright-mcp/ha-2.44';

async function openWithSlider(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.setExtraHTTPHeaders({ 'x-ha-shop-fixture': 'hero-slider' });
  await routeHeroFixtureImages(page);
  await dismissCookies(page);
  await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
  await hideBanner(page);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => null);
  await page.getByTestId('hero-slider').waitFor({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
}

const slider = (page: Page) => page.getByTestId('hero-slider');
const activeIndex = async (page: Page) => Number(await slider(page).getAttribute('data-active-index'));
/** The image the browser actually picked for slide i (the <picture> source). */
const slideImageSrc = (page: Page, i: number) =>
  page.getByTestId('hero-slide').nth(i).getByTestId('hero-slide-image')
    .evaluate(img => (img as HTMLImageElement).currentSrc);

async function waitForImage(page: Page, i: number) {
  await expect.poll(() => page.getByTestId('hero-slide').nth(i).getByTestId('hero-slide-image')
    .evaluate(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0)).toBe(true);
}

/** Full width, desktop crop, category heading above the fold. */
async function checkLayout(page: Page, viewportH: number) {
  const box = await slider(page).boundingBox();
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box!.x).toBe(0);
  expect(Math.round(box!.width)).toBe(clientWidth);
  const heading = page.getByRole('heading', { name: 'Kategorie', exact: true, level: 2 });
  const { top: headingTop, bottom: headingBottom } = await heading.evaluate(el => el.getBoundingClientRect().toJSON());
  console.log(`[hero] slider ${Math.round(box!.width)}×${Math.round(box!.height)} at y=${Math.round(box!.y)}, "Kategorie" y=${Math.round(headingTop)}–${Math.round(headingBottom)} of ${viewportH}`);
  // At the very top, in place of the video header; one stable (visually hidden) h1
  expect(box!.y).toBe(0);
  await expect(page.locator('main video')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Sklep' })).toHaveCount(1);
  expect(headingBottom).toBeLessThanOrEqual(viewportH);
  return box!;
}

test.describe('/sklep — hero slider (HA-2.44)', () => {
  test('without a slider block the video header stays', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await dismissCookies(page);
    await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('product-area').waitFor({ timeout: 20_000 });
    await expect(page.getByTestId('hero-slider')).toHaveCount(0);
    await expect(page.locator('main video')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Sklep' })).toHaveCount(1);
  });

  test('1440×900: full width, desktop crop, category heading visible, arrows and dots switch slides', async ({ page }) => {
    await openWithSlider(page, 1440, 900);
    await checkLayout(page, 900);
    await waitForImage(page, 0);
    expect(await slideImageSrc(page, 0)).toContain('ha244hero1desk');
    await expect(page.getByTestId('hero-next')).toBeVisible();
    await expect(page.getByTestId('hero-dot')).toHaveCount(3);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOT_DIR}/hero-1440.png` });

    expect(await activeIndex(page)).toBe(0);
    await page.getByTestId('hero-next').click();
    await expect(slider(page)).toHaveAttribute('data-active-index', '1');
    await page.getByTestId('hero-dot').nth(2).click();
    await expect(slider(page)).toHaveAttribute('data-active-index', '2');
    await page.getByTestId('hero-prev').click();
    await expect(slider(page)).toHaveAttribute('data-active-index', '1');
    // Only the active slide is reachable (CTA of hidden slides is inert)
    await expect(page.getByTestId('hero-slide').nth(1)).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('hero-slide').nth(0)).toHaveAttribute('aria-hidden', 'true');
  });

  test('375×812: separate phone crop, hotspot fallback, no arrows, dots and swipe switch slides', async ({ page }) => {
    await openWithSlider(page, 375, 812);
    await checkLayout(page, 812);
    await waitForImage(page, 0);
    expect(await slideImageSrc(page, 0)).toContain('ha244hero1mob');
    await expect(page.getByTestId('hero-next')).toBeHidden();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOT_DIR}/hero-375.png` });

    // Slide 2 has no phone image: the desktop image cropped around its hotspot (rect=…)
    await page.getByTestId('hero-dot').nth(1).click();
    await expect(slider(page)).toHaveAttribute('data-active-index', '1');
    await waitForImage(page, 1);
    const fallback = await slideImageSrc(page, 1);
    expect(fallback).toContain('ha244hero2desk');
    expect(fallback).toMatch(/rect=\d+,\d+,\d+,\d+/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOT_DIR}/hero-375-slide2-hotspot-fallback.png` });

    // Swipe left → next slide
    const box = (await slider(page).boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, y, { steps: 6 });
    await page.mouse.up();
    await expect(slider(page)).toHaveAttribute('data-active-index', '2');
  });

  test('manual only: no slide change after 8 s without interaction', async ({ page }) => {
    await openWithSlider(page, 1440, 900);
    expect(await activeIndex(page)).toBe(0);
    await page.waitForTimeout(8_000);
    expect(await activeIndex(page)).toBe(0);
    await expect(page.getByTestId('hero-slide').nth(0)).toHaveAttribute('data-active', 'true');
  });
});
