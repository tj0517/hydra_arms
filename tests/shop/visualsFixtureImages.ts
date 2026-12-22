/**
 * HA-3.20 — local stand-ins for the fictional Sanity image refs `image-ha320…` in
 * src/lib/shop/testFixtures/shopSectionsFixture.ts. Nothing is read from or written to Sanity.
 *
 * Unlike heroFixtureImages.ts these are real PNGs with the pixel size the URL asks for (`rect`,
 * `w`, `h`, as the Sanity CDN does), so a test can compare it with the size on screen. The
 * next/image optimizer URL is answered too: it fetches server-side, out of Playwright's reach.
 */
import * as path from 'path';
import type { Page } from '@playwright/test';
import sharp from 'sharp';

const DRAWINGS = ['binoculars', 'vest', 'knife', 'flashlight'];
/** Focal point (hotspot) drawn into the picture; the same values as in the fixture. */
const FOCAL: Record<string, [number, number]> = {
  slide1desk: [0.7, 0.5], slide1mob: [0.5, 0.5], slide2desk: [0.85, 0.3], bannerwide: [0.75, 0.5], bannersmall: [0.75, 0.5], photo: [0.75, 0.5],
};
export const FIXTURE_IMAGE = /^\/images\/.*\/ha320([a-z0-9]+)-(\d+)x(\d+)\.\w+$/;

function pictureSvg(name: string, w: number, h: number): Buffer {
  const [fx, fy] = FOCAL[name] ?? [0.5, 0.5];
  const step = Math.round(h / 60);
  // A nearly white photo: the hardest background for white text
  if (name === 'bright') return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#f4f4f0"/></svg>`);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#27503a"/><stop offset="1" stop-color="#111a1c"/></linearGradient>
  <pattern id="p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><path d="M0 0H${step}M0 0V${step}" stroke="#fff" stroke-opacity=".22" stroke-width="2"/></pattern></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/><rect width="${w}" height="${h}" fill="url(#p)"/>
  <rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="none" stroke="#ffd24d" stroke-width="12"/>
  <g font-family="monospace" fill="#fff" text-anchor="middle"><circle cx="${fx * w}" cy="${fy * h}" r="${h * 0.14}" fill="none" stroke="#ff4d4d" stroke-width="${h * 0.008}"/>
  <text x="${fx * w}" y="${fy * h}" font-size="${h * 0.045}">HOTSPOT</text><text x="${fx * w}" y="${fy * h + h * 0.05}" font-size="${h * 0.022}">${name} ${w}x${h} drobny tekst</text></g></svg>`);
}

const cache = new Map<string, Promise<Buffer>>();

/** The PNG the Sanity CDN would return for this image URL. */
export function fixtureImage(url: URL): Promise<Buffer> | null {
  const m = url.pathname.match(FIXTURE_IMAGE);
  if (!m) return null;
  const key = url.pathname + url.search;
  let png = cache.get(key);
  if (!png) {
    const [name, w, h] = [m[1], Number(m[2]), Number(m[3])];
    let out = sharp(DRAWINGS.includes(name) ? path.join(process.cwd(), 'public/img/draws', `${name}.png`) : pictureSvg(name, w, h));
    const rect = url.searchParams.get('rect')?.split(',').map(Number);
    if (rect) out = out.extract({ left: rect[0], top: rect[1], width: rect[2], height: rect[3] });
    const num = (k: string) => Number(url.searchParams.get(k)) || undefined;
    if (num('w') || num('h')) out = out.resize({ width: num('w'), height: num('h'), fit: 'cover' });
    png = out.png({ compressionLevel: 3 }).toBuffer();
    cache.set(key, png);
  }
  return png;
}

/** Serve the fixture images; call before page.goto(). */
export async function routeVisualsFixtureImages(page: Page) {
  await page.route(/cdn\.sanity\.io(\/|%2F)images(\/|%2F).*ha320/, async route => {
    const requested = new URL(route.request().url());
    const optimized = requested.pathname === '/_next/image';
    const source = optimized ? new URL(requested.searchParams.get('url')!) : requested;
    let body = await fixtureImage(source);
    if (!body) return route.fulfill({ status: 404, body: '' });
    if (optimized) {
      body = await sharp(body).resize({ width: Number(requested.searchParams.get('w')), withoutEnlargement: true }).png().toBuffer();
    }
    await route.fulfill({ status: 200, contentType: 'image/png', body });
  });
}
