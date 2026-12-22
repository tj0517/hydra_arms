/**
 * HA-3.20 — "Rysunek" tiles, slider height, sharp section images. Rendered from the local section
 * fixtures `shop-visuals…` (header `x-ha-shop-fixture`, dev server only; Sanity is read-only).
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { dismissCookies, hideBanner } from './fixtures';
import { routeVisualsFixtureImages } from './visualsFixtureImages';

const SHOT_DIR = '.playwright-mcp/ha-3.20';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };

async function open(page: Page, size: { width: number; height: number }, fixture = 'shop-visuals') {
  await page.setViewportSize(size);
  await page.setExtraHTTPHeaders({ 'x-ha-shop-fixture': fixture });
  await routeVisualsFixtureImages(page);
  await dismissCookies(page);
  await page.goto('/sklep', { waitUntil: 'domcontentloaded' });
  await hideBanner(page);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.getByTestId(fixture === 'shop-visuals-empty' ? 'drawing-tiles' : 'hero-slider').first().waitFor({ timeout: 20_000 });
}

const heightOf = async (l: Locator) => (await l.boundingBox())!.height;
const banner = (page: Page, heading: string) =>
  page.locator('main section').filter({ has: page.getByRole('heading', { name: heading, exact: true }) });

/** Size on screen and the real pixel size of the file the browser picked (naturalWidth of a srcset image is divided by its density). */
async function measure(image: Locator) {
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 15_000 }).toBe(true);
  return image.evaluate(async (el: HTMLImageElement) => {
    const file = new Image();
    file.src = el.currentSrc;
    await file.decode();
    // offsetWidth: layout size, untouched by hover/entry transforms
    return { box: [el.offsetWidth, el.offsetHeight], file: [file.naturalWidth, file.naturalHeight], url: decodeURIComponent(el.currentSrc) };
  });
}

test.describe('"Rysunek" tiles', () => {
  test('1440×900: large drawing, only the filled fields, the whole card is the link', async ({ page }) => {
    await open(page, DESKTOP);
    const cards = mainTiles(page);
    await expect(cards).toHaveCount(4);
    await cards.first().scrollIntoViewIfNeeded();

    const tops = new Set<number>();
    for (let i = 0; i < 4; i++) {
      const card = cards.nth(i);
      const { box, file } = await measure(card.getByTestId('tile-drawing'));
      const cardBox = (await card.boundingBox())!;
      tops.add(Math.round(cardBox.y));
      const drawn = Math.min(box[0], (box[1] * file[0]) / file[1]); // object-contain
      console.log(`[drawing ${i + 1}] card ${Math.round(cardBox.width)} px, drawing ${Math.round(drawn)} px = ${Math.round((100 * drawn) / cardBox.width)}%, file ${file.join('×')}`);
      // The drawing area; a portrait file is narrower inside it (vest: 59%, the same as on /o-nas).
      expect(box[0] / cardBox.width).toBeGreaterThanOrEqual(0.6);
      expect(drawn / cardBox.width).toBeGreaterThanOrEqual(file[0] < file[1] ? 0.58 : 0.6);
    }
    expect(tops.size).toBe(1); // 4 columns

    // Only what is filled in; the button is not a second link inside the card
    const expected = [
      { href: '/sklep?cat=4003', tag: 'Optyka', desc: true, button: true },
      { href: '/sklep?cat=2003', tag: 'Ochrona', desc: true, button: false },
      { href: '/sklep?cat=2005', tag: null, desc: false, button: false },
      { href: '/sklep?cat=7004', tag: null, desc: false, button: true },
    ];
    for (const [i, e] of expected.entries()) {
      const card = cards.nth(i);
      expect(await card.evaluate(el => el.tagName)).toBe('A');
      await expect(card).toHaveAttribute('href', e.href);
      await expect(card.locator('a')).toHaveCount(0);
      await expect(card.getByRole('heading', { level: 3 })).toHaveCount(1);
      await expect(card.locator('p')).toHaveCount(e.desc ? 1 : 0);
      await expect(card.getByText('Zobacz produkty')).toHaveCount(e.button ? 1 : 0);
      if (e.tag) await expect(card.getByText(e.tag, { exact: true })).toBeVisible();
      else await expect(card.locator('div.border')).toHaveCount(0);
    }

    // A click on the drawing itself opens the link
    await cards.nth(2).getByTestId('tile-drawing').click();
    await expect(page).toHaveURL(/\/sklep\?cat=2005/);
  });

  test('375×812: 2 cards per row, nothing sticks out of a card', async ({ page }) => {
    await open(page, PHONE);
    const cards = mainTiles(page);
    await expect(cards).toHaveCount(4);
    const boxes = await Promise.all([0, 1, 2, 3].map(async i => (await cards.nth(i).boundingBox())!));
    expect(boxes[0].y).toBe(boxes[1].y);
    expect(boxes[2].y).toBe(boxes[3].y);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    for (let i = 0; i < 4; i++) {
      expect(await cards.nth(i).evaluate(el => el.scrollWidth - el.clientWidth), `card ${i + 1}`).toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  });
});

/** The main "Rysunek" grid of the fixture. */
const mainTiles = (page: Page) => banner(page, 'Kategorie z rysunkiem').getByTestId('drawing-tile');

/** Position, padding and lines of each card, measured from the left edge of the screen. */
const cellGeometry = (cells: Locator) => cells.evaluateAll(els => els.map(el => {
  const box = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const drawing = el.querySelector('img')!;
  return {
    x: box.x, width: box.width, padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft],
    lines: [s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth], lineColor: s.borderBottomColor,
    drawing: [drawing.offsetWidth, drawing.offsetHeight], title: getComputedStyle(el.querySelector('h3')!).font,
  };
}));

test.describe('"Rysunek" grid vs the client-segment cards on /o-nas', () => {
  for (const size of [DESKTOP, { width: 1920, height: 1080 }, { width: 800, height: 1000 }]) {
    test(`${size.width}×${size.height}: same cells, lines and padding, edge to edge`, async ({ page }) => {
      await open(page, size);
      const tiles = await cellGeometry(mainTiles(page));
      const grid = (await page.getByTestId('drawing-tiles').first().boundingBox())!;
      await page.goto('/o-nas', { waitUntil: 'domcontentloaded' });
      const cards = await cellGeometry(page.locator('div.grid > div').filter({ has: page.getByRole('heading', { level: 3, name: /^(Siły Zbrojne|Służby mundurowe|Przemysł B2B|Rynek cywilny)$/ }) }));
      console.log(`[full width ${size.width}] grid x=${grid.x} w=${grid.width}; tiles ${tiles.map(t => `${t.x}+${t.width}`).join(' ')}; /o-nas ${cards.map(t => `${t.x}+${t.width}`).join(' ')}`);
      expect(grid.x).toBe(0);
      expect(grid.width).toBe(await page.evaluate(() => document.documentElement.clientWidth));
      expect(cards).toHaveLength(4);
      expect(tiles).toEqual(cards);
    });
  }

  test('375×812: edge to edge with the page padding of /o-nas on the outer sides, one line between the 2 cards', async ({ page }) => {
    await open(page, PHONE);
    const tiles = await cellGeometry(mainTiles(page));
    await page.goto('/o-nas', { waitUntil: 'domcontentloaded' });
    const [card] = await cellGeometry(page.locator('div.grid > div').filter({ has: page.getByRole('heading', { level: 3, name: 'Siły Zbrojne' }) }));
    expect([tiles[0].x, tiles[1].x + tiles[1].width]).toEqual([0, PHONE.width]);
    expect([tiles[0].padding[3], tiles[1].padding[1]]).toEqual([card.padding[3], card.padding[1]]);
    expect(tiles.map(t => t.lines[0])).toEqual(['1px', '0px', '1px', '0px']);
    for (const t of tiles) expect([t.title, t.lineColor, t.lines[1], t.padding[0]]).toEqual([card.title, card.lineColor, card.lines[1], card.padding[0]]);
  });

  test('photo tiles keep the shop width', async ({ page }) => {
    await open(page, { width: 1920, height: 1080 });
    const box = (await banner(page, 'Kafelki ze zdjęciem').boundingBox())!;
    expect([box.x, box.width]).toEqual([260, 1400]);
  });
});

test('a grid saved earlier as "Ikona" shows as "Rysunek": large drawings, no tile background', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => { if (!/setAttribute/.test(e.message)) errors.push(e.message); }); // dismissCookies runs before <html> exists
  await open(page, DESKTOP);
  const section = banner(page, 'Zapisane jako ikona');
  const cards = section.getByTestId('drawing-tile');
  await expect(cards).toHaveCount(2);
  await expect(section.getByTestId('tile-image')).toHaveCount(0); // the stored background / photo is not used
  for (const [i, href] of ['/sklep?cat=4003', '/sklep?cat=2003'].entries()) {
    await expect(cards.nth(i)).toHaveAttribute('href', href);
    const { box } = await measure(cards.nth(i).getByTestId('tile-drawing'));
    expect(box[1]).toBe(260);
  }
  const box = (await section.getByTestId('drawing-tiles').boundingBox())!;
  expect([box.x, box.width]).toEqual([0, DESKTOP.width]);
  expect(errors).toEqual([]);
});

test.describe('empty card fields leave no space', () => {
  /** Vertical distances inside each card, in px. */
  const layout = (page: Page, heading: string) => banner(page, heading).getByTestId('drawing-tile').evaluateAll(els => els.map(el => {
    const rect = (e: Element) => e.getBoundingClientRect();
    const title = el.querySelector('h3')!;
    const desc = el.querySelector('p');
    const button = [...el.querySelectorAll('span')].find(s => s.textContent === 'Zobacz produkty')?.closest('div');
    const last = button ?? desc ?? title;
    const s = getComputedStyle(el);
    const px = (n: number) => Math.round(n * 10) / 10;
    return {
      titleToButton: button ? px(rect(button).top - rect(title).bottom) : null,
      descToButton: button && desc ? px(rect(button).top - rect(desc).bottom) : null,
      drawingToTitle: px(rect(title).top - rect(el.querySelector('img')!).bottom),
      // what is left under the last filled field, beyond the card padding and line
      unused: px(rect(el).bottom - rect(last).bottom - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth)),
      buttonTop: button ? px(rect(button).top) : null,
    };
  }));

  for (const size of [DESKTOP, PHONE]) {
    const at = `${size.width}×${size.height}`;
    const drawingGap = size === DESKTOP ? 32 : 24; // the drawing's own bottom margin, as on /o-nas

    test(`${at}: (a) title + button, (b) title only`, async ({ page }) => {
      await open(page, size, 'shop-visuals-empty');
      const a = await layout(page, 'Tytuł i przycisk');
      const b = await layout(page, 'Sam tytuł');
      console.log(`[empty ${at}] a ${JSON.stringify(a[0])}\n[empty ${at}] b ${JSON.stringify(b[0])}`);
      for (const c of a) expect(c).toMatchObject({ titleToButton: 32, drawingToTitle: drawingGap, unused: 0 });
      for (const c of b) expect(c).toMatchObject({ titleToButton: null, drawingToTitle: drawingGap, unused: 0 });
    });

    test(`${at}: (c) mixed row — buttons in one line, as on /o-nas`, async ({ page }) => {
      await open(page, size, 'shop-visuals-empty');
      const c = await layout(page, 'Rząd mieszany');
      console.log(`[empty ${at}] c ${JSON.stringify(c)}`);
      expect(c[0].descToButton).toBe(32);
      for (let row = 0; row < 4; row += size === DESKTOP ? 4 : 2) {
        const tops = c.slice(row, row + (size === DESKTOP ? 4 : 2)).map(x => x.buttonTop);
        expect(new Set(tops).size).toBe(1);
      }
    });
  }
});

test.describe('slider height', () => {
  for (const size of [DESKTOP, PHONE]) {
    const at = `${size.width}×${size.height}`;

    test(`${at}: a block without the field is ¾ of the screen`, async ({ page }) => {
      await open(page, size);
      const h = await heightOf(page.getByTestId('hero-slider'));
      console.log(`[slider ${at}] default ${h} px = ${((100 * h) / size.height).toFixed(1)}%`);
      expect(Math.abs(h / size.height - 0.75)).toBeLessThanOrEqual(0.02);
    });

    test(`${at}: full and half equal the banner, compact is 360/400 px, the text fits`, async ({ page }) => {
      const compact = size === DESKTOP ? 400 : 360;
      for (const [name, expected] of [['full', 'Baner pełny'], ['half', 'Baner szeroki'], ['compact', compact]] as const) {
        await open(page, size, `shop-visuals-${name}`);
        const slider = page.getByTestId('hero-slider');
        const h = await heightOf(slider);
        const target = typeof expected === 'number' ? expected : await heightOf(banner(page, expected));
        console.log(`[slider ${at}] ${name} ${h} px, expected ${target}`);
        expect(h).toBe(target);
        // Text between the site header (92 px) and the dots
        const slide = page.getByTestId('hero-slide').first();
        const heading = (await slide.getByRole('heading').boundingBox())!;
        const cta = (await slide.getByRole('link').boundingBox())!;
        expect(heading.y).toBeGreaterThanOrEqual(90);
        const dots = (await page.getByTestId('hero-dot').last().boundingBox())!;
        expect(cta.y + cta.height).toBeLessThanOrEqual(dots.y);
        // The floating cart button must not cover the dots while the slider is at the top of the page
        const cart = (await page.getByTestId('cart-trigger').boundingBox())!;
        const covered = dots.x + dots.width > cart.x && dots.y + dots.height > cart.y && dots.y < cart.y + cart.height;
        expect(covered, `${name}: cart over the dots`).toBe(false);
      }
    });
  }

  test('375×812: the phone image is used at ¾', async ({ page }) => {
    await open(page, PHONE);
    const slides = page.getByTestId('hero-slide');
    expect((await measure(slides.nth(0).getByTestId('hero-slide-image'))).url).toContain('ha320slide1mob');
    expect((await measure(slides.nth(1).getByTestId('hero-slide-image'))).url).toContain('ha320slide2desk');
  });
});

test.describe('slider text (tj review 2026-12-22)', () => {
  const SIDEWAYS = { width: 812, height: 375 };
  const px = (n: number) => Math.round(n * 10) / 10;
  type Rect = { left: number; top: number; right: number; bottom: number };

  /** Rectangles and type of the first slide's text, and of everything it must stay clear of. */
  async function layout(page: Page) {
    await page.evaluate(() => document.fonts.ready);
    const rect = async (l: Locator): Promise<Rect | null> => {
      if (!(await l.isVisible())) return null;
      const b = (await l.boundingBox())!;
      return { left: px(b.x), top: px(b.y), right: px(b.x + b.width), bottom: px(b.y + b.height) };
    };
    const slide = page.getByTestId('hero-slide').first();
    return {
      slider: (await rect(page.getByTestId('hero-slider')))!,
      heading: (await rect(slide.getByRole('heading')))!,
      subtitle: (await rect(slide.locator('p')))!,
      cta: (await rect(slide.getByRole('link')))!,
      others: {
        header: await rect(page.locator('body nav').first()),
        firstDot: await rect(page.getByTestId('hero-dot').first()),
        lastDot: await rect(page.getByTestId('hero-dot').last()),
        prev: await rect(page.getByTestId('hero-prev')),
        next: await rect(page.getByTestId('hero-next')),
        cart: await rect(page.getByTestId('cart-trigger')),
      },
    };
  }

  /** Type sizes, spacing and button padding of a block's heading, subtitle and button. */
  const type = (root: Locator) => root.evaluate(el => ['h2', 'p', 'a'].map(q => {
    const s = getComputedStyle(el.querySelector(q)!);
    return [s.fontSize, s.lineHeight, s.fontWeight, s.letterSpacing, s.maxWidth, s.marginBottom, s.padding].join(' | ');
  }));

  for (const size of [DESKTOP, PHONE]) {
    const at = `${size.width}×${size.height}`;
    for (const [name, fixture] of [['¾ (no height saved)', ''], ['full', '-full']]) {
      test(`${at}, ${name}: text at the bottom left, just above the dots, in the type of the large banner`, async ({ page }) => {
        await open(page, size, `shop-visuals${fixture}`);
        const l = await layout(page);
        console.log(`[text ${at}] ${name} ${JSON.stringify(l)}`);
        expect.soft(await type(page.getByTestId('hero-slide').first()), 'size').toEqual(await type(banner(page, 'Baner szeroki')));
        const left = size === DESKTOP ? 106.4 : 32; // the container edge from before this change
        expect([l.heading.left, l.subtitle.left, l.cta.left]).toEqual([left, left, left]);
        expect(px(l.others.firstDot!.top - l.cta.bottom), 'position: button to dots').toBe(24);

        // A single slide has no dots; the distance from the bottom edge stays
        const fromEdge = px(l.slider.bottom - l.cta.bottom);
        await open(page, size, `shop-visuals-single${fixture}`);
        const single = await layout(page);
        expect(single.others.firstDot).toBeNull();
        expect(px(single.slider.bottom - single.cta.bottom)).toBe(fromEdge);
      });
    }

    test(`${at}: half and compact stay as they were`, async ({ page }) => {
      // Measured on e551c7a: [heading top, subtitle top, button top, button bottom], font sizes
      const before = size === DESKTOP
        ? { half: [216, 273, 325, 363], compact: [156, 213, 265, 303], left: 106.4, fonts: ['36px', '18px', '12px'] }
        : { half: [181.5, 219.5, 279.5, 317.5], compact: [141.5, 179.5, 239.5, 277.5], left: 32, fonts: ['24px', '14px', '12px'] };
      for (const name of ['half', 'compact'] as const) {
        await open(page, size, `shop-visuals-${name}`);
        const l = await layout(page);
        expect([l.heading.top, l.subtitle.top, l.cta.top, l.cta.bottom], name).toEqual(before[name]);
        expect(l.heading.left).toBe(before.left);
        expect((await type(page.getByTestId('hero-slide').first())).map(t => t.split(' | ')[0])).toEqual(before.fonts);
      }
    });
  }

  for (const size of [DESKTOP, PHONE, SIDEWAYS]) {
    for (const [name, fixture] of [['¾', ''], ['full', '-full']]) {
      test(`${size.width}×${size.height}, ${name}: the longest text covers nothing and is not cut`, async ({ page }) => {
        await open(page, size, `shop-visuals-long${fixture}`);
        const l = await layout(page);
        console.log(`[long ${size.width}×${size.height}] ${name} ${JSON.stringify(l)}`);
        const fonts = (await type(page.getByTestId('hero-slide').first())).map(t => t.split(' | ')[0]);
        expect(fonts).toEqual([[60, 20, 12], [36, 18, 12], [24, 14, 12]][[DESKTOP, PHONE, SIDEWAYS].indexOf(size)].map(n => `${n}px`));
        for (const part of ['heading', 'subtitle', 'cta'] as const) {
          const t = l[part];
          expect(t.top, `${part} inside the slider`).toBeGreaterThanOrEqual(l.slider.top);
          for (const [other, o] of Object.entries(l.others)) {
            if (!o) continue;
            const overlap = t.left < o.right && t.right > o.left && t.top < o.bottom && t.bottom > o.top;
            expect(overlap, `${part} over ${other}`).toBe(false);
          }
        }
      });
    }
  }
});

test.describe('sharp images on a 2× screen', () => {
  test.use({ deviceScaleFactor: 2 });

  function expectSharp(label: string, m: Awaited<ReturnType<typeof measure>>, sourceWidth: number) {
    console.log(`[sharp] ${label}: shown ${m.box.join('×')}, file ${m.file.join('×')}`);
    expect(m.url).not.toContain('w=1600&h=800');
    expect(m.file[0]).toBeGreaterThanOrEqual(Math.min(m.box[0] * 2, sourceWidth));
  }

  test('banner: file at least 2× the shown width, or the whole source', async ({ page }) => {
    await open(page, DESKTOP);
    expectSharp('banner half', await measure(page.getByAltText('Baner szeroki')), 3840);
    expectSharp('banner compact', await measure(page.getByAltText('Baner wąski')), 1920);
  });

  test('slider and tiles: file at least 2× the shown width', async ({ page }) => {
    await open(page, DESKTOP);
    expectSharp('slide ¾', await measure(page.getByTestId('hero-slide-image').first()), 3840);
    expectSharp('drawing', await measure(page.getByTestId('tile-drawing').first()), 1000);
    expectSharp('photo tile', await measure(page.getByAltText('Zdjęcie A')), 2400);
  });
});

test.describe('screenshots', () => {
  for (const [name, size] of [['1440', DESKTOP], ['375', PHONE]] as const) {
    test(`tiles, slider heights and banners at ${name}`, async ({ page }) => {
      test.setTimeout(60_000);
      for (const f of ['', '-full', '-half', '-compact']) {
        await open(page, size, `shop-visuals${f}`);
        await measure(page.getByTestId('hero-slide-image').first());
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `${SHOT_DIR}/slider${f || '-three-quarters'}-${name}.png` });
      }
      const tiles = page.getByTestId('drawing-tiles').first();
      for (let i = 0; i < 4; i++) await measure(page.getByTestId('tile-drawing').nth(i));
      await tiles.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 200));
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${SHOT_DIR}/tiles-${name}.png` });

      await open(page, size, 'shop-visuals-empty');
      for (const [file, heading] of [['a', 'Tytuł i przycisk'], ['b', 'Sam tytuł'], ['c', 'Rząd mieszany']]) {
        const section = banner(page, heading);
        for (let i = 0; i < 4; i++) await measure(section.getByTestId('tile-drawing').nth(i));
        await section.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOT_DIR}/empty-${file}-${name}.png` });
      }
    });
  }
});
