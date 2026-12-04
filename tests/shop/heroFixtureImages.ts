/**
 * HA-2.44 — local stand-ins for the fictional Sanity image refs in
 * src/lib/shop/testFixtures/shopSectionsFixture.ts. Nothing is read from or written to Sanity.
 *
 * Every cdn.sanity.io/images/…/ha244hero… request is answered with an SVG drawn at the
 * asset's own size; the `rect` parameter the image-url builder computes from the hotspot
 * becomes the SVG viewBox, so the phone fallback really shows the hotspot-centred crop
 * (the red "HOTSPOT" ring) the way the Sanity CDN would.
 */
import type { Page } from '@playwright/test';

interface FixtureImage { label: string; from: string; to: string; hotspot?: { x: number; y: number } }

const IMAGES: Record<string, FixtureImage> = {
  ha244hero1desk: { label: 'SLAJD 1 · KADR KOMPUTER', from: '#1d3b2a', to: '#0b0f0c', hotspot: { x: 0.7, y: 0.5 } },
  ha244hero1mob: { label: 'SLAJD 1 · KADR TELEFON', from: '#2a4d38', to: '#0b0f0c' },
  ha244hero2desk: { label: 'SLAJD 2 · KADR KOMPUTER', from: '#3b2a1d', to: '#0f0c0b', hotspot: { x: 0.75, y: 0.5 } },
  ha244hero3desk: { label: 'SLAJD 3 · KADR KOMPUTER', from: '#1d2a3b', to: '#0b0c0f', hotspot: { x: 0.3, y: 0.5 } },
  ha244hero3mob: { label: 'SLAJD 3 · KADR TELEFON', from: '#2a384d', to: '#0b0c0f' },
};

function svg(img: FixtureImage, w: number, h: number, viewBox: string): string {
  const ring = img.hotspot
    ? `<circle cx="${img.hotspot.x * w}" cy="${img.hotspot.y * h}" r="${h * 0.22}" fill="none" stroke="#ff4d4d" stroke-width="6"/>
       <text x="${img.hotspot.x * w}" y="${img.hotspot.y * h + 10}" fill="#ff4d4d" font-family="monospace" font-size="${h * 0.07}" text-anchor="middle">HOTSPOT</text>`
    : '';
  const lines = Array.from({ length: 12 }, (_, i) => `<line x1="${(i * w) / 12}" y1="0" x2="${(i * w) / 12}" y2="${h}" stroke="#ffffff" stroke-opacity="0.06"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${img.from}"/><stop offset="1" stop-color="${img.to}"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>${lines}
  <text x="${w - 24}" y="${h * 0.3}" fill="#ffffff" fill-opacity="0.35" font-family="monospace" font-size="${h * 0.05}" text-anchor="end">${img.label}</text>
  ${ring}
</svg>`;
}

/** Serve the fixture images; call before page.goto(). */
export async function routeHeroFixtureImages(page: Page) {
  await page.route(/^https:\/\/cdn\.sanity\.io\/images\/.*\/(ha244hero\w+)-(\d+)x(\d+)\.\w+/, async route => {
    const url = new URL(route.request().url());
    const m = url.pathname.match(/\/(ha244hero\w+)-(\d+)x(\d+)\.\w+$/);
    const img = m ? IMAGES[m[1]] : undefined;
    if (!m || !img) return route.fulfill({ status: 404, body: '' });
    const w = Number(m[2]);
    const h = Number(m[3]);
    const rect = url.searchParams.get('rect');
    const viewBox = rect ? rect.split(',').join(' ') : `0 0 ${w} ${h}`;
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg(img, w, h, viewBox) });
  });
}
