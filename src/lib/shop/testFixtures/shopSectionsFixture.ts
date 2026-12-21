/**
 * TEST-ONLY /sklep sections (HA-2.44) — never reaches a production build.
 *
 * The only Sanity dataset is production and is read-only for agents, so the hero slider is
 * rendered from this fixture instead (HA-2.43 approach). page.tsx imports this module only
 * inside `process.env.NODE_ENV !== 'production' && SHOP_TEST_FIXTURES === '1'`; `next build`
 * inlines NODE_ENV and drops the branch together with this chunk (check: after a build,
 * `grep -rl ha244hero .next/` must print nothing).
 *
 * Image refs are fictional (`image-ha244…`); Playwright answers cdn.sanity.io for them with
 * local SVGs (tests/shop/heroFixtureImages.ts). No Sanity or Supabase writes.
 */
import type { ShopSection } from '@/components/shop/ShopPageSections'

const img = (ref: string, hotspot?: { x: number; y: number }) => ({
  _type: 'image',
  asset: { _type: 'reference', _ref: ref },
  ...(hotspot
    ? { hotspot: { x: hotspot.x, y: hotspot.y, width: 0.2, height: 0.4 }, crop: { top: 0, bottom: 0, left: 0, right: 0 } }
    : {}),
})

const SLIDER: ShopSection = {
  _key: 'ha244-hero',
  _type: 'shopHeroSliderBlock',
  slides: [
    {
      _key: 's1',
      heading: 'Optyka na sezon',
      subtitle: 'Lunety, kolimatory i lornetki od sprawdzonych producentów.',
      ctaText: 'ZOBACZ OPTYKĘ',
      ctaLink: '/sklep?cat=4003',
      image: img('image-ha244hero1desk-1920x533-svg', { x: 0.7, y: 0.5 }),
      mobileImage: img('image-ha244hero1mob-750x720-svg'),
    },
    {
      _key: 's2',
      heading: 'Wyposażenie taktyczne',
      subtitle: 'Plecaki, pasy i rękawice — bez kadru mobilnego (kadr z komputera wokół hotspotu).',
      ctaText: 'DO KATEGORII',
      ctaLink: '/sklep?cat=2003',
      image: img('image-ha244hero2desk-1920x533-svg', { x: 0.75, y: 0.5 }),
    },
    {
      _key: 's3',
      heading: 'Pielęgnacja broni',
      subtitle: 'Środki czyszczące i akcesoria serwisowe.',
      ctaText: 'SPRAWDŹ',
      ctaLink: '/sklep?cat=7004',
      image: img('image-ha244hero3desk-1920x533-svg', { x: 0.3, y: 0.5 }),
      mobileImage: img('image-ha244hero3mob-750x720-svg'),
    },
  ],
}

const CATEGORIES: ShopSection = {
  _key: 'ha244-categories',
  _type: 'shopTileGridBlock',
  subtitle: 'Katalog',
  heading: 'Kategorie',
  columns: '4',
  tiles: [
    { _key: 't1', label: 'Optyka', link: '/sklep?cat=4003' },
    { _key: 't2', label: 'Plecaki i torby', link: '/sklep?cat=2003' },
    { _key: 't3', label: 'Pasy i szelki', link: '/sklep?cat=2005' },
    { _key: 't4', label: 'Pielęgnacja broni', link: '/sklep?cat=7004' },
  ],
}

/** Fixture sets by name (request header `x-ha-shop-fixture`). Unknown name → null (Sanity as usual). */
// HA-3.15: a Nowości block — the newest products with an image (the seed's variant group
// 315001..315003 holds the highest ids), resolved from the local database like any block.
const NEW_ARRIVALS: ShopSection = {
  _key: 'ha315-new',
  _type: 'shopProductPickerBlock',
  heading: 'Nowości',
  selectionMode: 'new_arrivals',
  limit: 4,
  layout: '4col',
}

export function shopSectionsFixture(name: string): ShopSection[] | null {
  if (name === 'hero-slider') return [SLIDER, CATEGORIES]
  if (name === 'new-arrivals') return [NEW_ARRIVALS]
  return null
}
