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
 *
 * HA-3.20 adds the `shop-visuals…` sets: "Rysunek" tiles, the slider at each height, banners with
 * a wide image. Their refs (`image-ha320…`) are answered by tests/shop/visualsFixtureImages.ts.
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

// ── HA-3.20 ──────────────────────────────────────────────────────────────────
const VISUALS_SLIDER: Extract<ShopSection, { _type: 'shopHeroSliderBlock' }> = {
  _key: 'ha320-hero',
  _type: 'shopHeroSliderBlock', // no `height`: a block saved before the field existed
  slides: [
    {
      _key: 'v1',
      heading: 'Optyka na sezon',
      subtitle: 'Lunety, kolimatory i lornetki od sprawdzonych producentów.',
      ctaText: 'ZOBACZ OPTYKĘ',
      ctaLink: '/sklep?cat=4003',
      image: img('image-ha320slide1desk-3840x2400-png', { x: 0.7, y: 0.5 }),
      mobileImage: img('image-ha320slide1mob-1290x2796-png'),
    },
    {
      _key: 'v2',
      heading: 'Wyposażenie taktyczne',
      subtitle: 'Plecaki, pasy i rękawice.',
      image: img('image-ha320slide2desk-3840x2400-png', { x: 0.85, y: 0.3 }),
    },
  ],
}

/** The longest text Studio accepts (80 + 160 characters) over a nearly white photo. */
const LONG_SLIDER: typeof VISUALS_SLIDER = {
  ...VISUALS_SLIDER,
  slides: ['v1', 'v2'].map(_key => ({
    _key,
    heading: 'Noktowizja, termowizja i optyka dzienna dla myśliwych, strzelców i służb w kraju',
    subtitle: 'Lunety, kolimatory, lornetki i dalmierze od sprawdzonych producentów. Montaż, przystrzelanie i serwis na miejscu, a doradca pomoże dobrać sprzęt do Twojej broni',
    ctaText: 'ZOBACZ OPTYKĘ',
    ctaLink: '/sklep?cat=4003',
    image: img('image-ha320bright-3840x2400-png'),
  })),
}
const oneSlide = (block: typeof VISUALS_SLIDER) => ({ ...block, slides: block.slides?.slice(0, 1) })

const VISUALS_SECTIONS: ShopSection[] = [
  {
    _key: 'ha320-drawings',
    _type: 'shopTileGridBlock',
    subtitle: 'Katalog',
    heading: 'Kategorie z rysunkiem',
    variant: 'icon',
    columns: '4',
    tiles: [
      {
        _key: 'd1', label: 'Lornetki i lunety', tag: 'Optyka', ctaText: 'Zobacz produkty', link: '/sklep?cat=4003',
        description: 'Lornetki, lunety i kolimatory do obserwacji i strzelectwa.',
        icon: img('image-ha320binoculars-1000x1000-png'),
      },
      {
        _key: 'd2', label: 'Kamizelki taktyczne', tag: 'Ochrona', link: '/sklep?cat=2003',
        description: 'Kamizelki i pasy — bez przycisku.',
        icon: img('image-ha320vest-738x910-png'),
      },
      { _key: 'd3', label: 'Noże', link: '/sklep?cat=2005', icon: img('image-ha320knife-1000x1000-png') },
      {
        _key: 'd4', label: 'Latarki', ctaText: 'Zobacz produkty', link: '/sklep?cat=7004',
        icon: img('image-ha320flashlight-1000x1000-png'),
      },
    ],
  },
  {
    _key: 'ha320-banner-half', _type: 'shopBannerBlock', height: 'half',
    heading: 'Baner szeroki', subtitle: 'Zdjęcie 3840×1200, połowa ekranu', ctaText: 'ZOBACZ', ctaLink: '/sklep',
    image: img('image-ha320bannerwide-3840x1200-png', { x: 0.75, y: 0.5 }),
  },
  {
    _key: 'ha320-banner-compact', _type: 'shopBannerBlock', height: 'compact',
    heading: 'Baner wąski', subtitle: 'Zdjęcie 1920×600, kompaktowy',
    image: img('image-ha320bannersmall-1920x600-png', { x: 0.75, y: 0.5 }),
  },
  {
    _key: 'ha320-banner-full', _type: 'shopBannerBlock', height: 'full',
    heading: 'Baner pełny', image: img('image-ha320bannerwide-3840x1200-png', { x: 0.75, y: 0.5 }),
  },
  {
    _key: 'ha320-photo', _type: 'shopTileGridBlock', heading: 'Kafelki ze zdjęciem', columns: '2',
    tiles: [
      { _key: 'p1', label: 'Zdjęcie A', link: '/sklep', image: img('image-ha320photo-2400x1600-png', { x: 0.75, y: 0.5 }) },
      { _key: 'p2', label: 'Zdjęcie B', link: '/sklep', image: img('image-ha320photo-2400x1600-png') },
    ],
  },
  {
    // A grid saved in Studio before HA-3.20 as "Ikona": no tag or button; a photo that must not show
    _key: 'ha320-legacy', _type: 'shopTileGridBlock', heading: 'Zapisane jako ikona', variant: 'icon', columns: '4',
    tiles: [
      { _key: 'i1', label: 'Ikona A', description: 'Opis', link: '/sklep?cat=4003', icon: img('image-ha320knife-1000x1000-png') },
      { _key: 'i2', label: 'Ikona B', link: '/sklep?cat=2003', image: img('image-ha320photo-2400x1600-png'), icon: img('image-ha320flashlight-1000x1000-png') },
    ],
  },
]

/** Cards with empty fields: only title + button, only title, and a row where some have a description. */
type DrawingTile = NonNullable<Extract<ShopSection, { _type: 'shopTileGridBlock' }>['tiles']>[number]
const emptyFieldsGrid = (key: string, heading: string, extra: Array<Partial<DrawingTile>>): ShopSection => ({
  _key: `ha320-${key}`, _type: 'shopTileGridBlock', heading, variant: 'icon', columns: '4',
  tiles: ['Lornetki', 'Kamizelki', 'Noże', 'Latarki'].map((label, i) => ({
    _key: `${key}${i}`, label, link: '/sklep',
    icon: img(['image-ha320binoculars-1000x1000-png', 'image-ha320vest-738x910-png', 'image-ha320knife-1000x1000-png', 'image-ha320flashlight-1000x1000-png'][i]),
    ...extra[i % extra.length],
  })),
})
const BUTTON = { ctaText: 'Zobacz produkty' }
const EMPTY_FIELDS: ShopSection[] = [
  emptyFieldsGrid('a', 'Tytuł i przycisk', [BUTTON]),
  emptyFieldsGrid('b', 'Sam tytuł', [{}]),
  emptyFieldsGrid('c', 'Rząd mieszany', [{ ...BUTTON, description: 'Lornetki, lunety i kolimatory do obserwacji i strzelectwa, od sprawdzonych producentów.' }, BUTTON]),
]

export function shopSectionsFixture(name: string): ShopSection[] | null {
  if (name === 'shop-visuals-empty') return EMPTY_FIELDS
  if (name === 'shop-visuals') return [VISUALS_SLIDER, ...VISUALS_SECTIONS]
  if (name === 'shop-visuals-full') return [{ ...VISUALS_SLIDER, height: 'full' }, ...VISUALS_SECTIONS]
  if (name === 'shop-visuals-half') return [{ ...VISUALS_SLIDER, height: 'half' }, ...VISUALS_SECTIONS]
  if (name === 'shop-visuals-compact') return [{ ...VISUALS_SLIDER, height: 'compact' }, ...VISUALS_SECTIONS]
  if (name === 'shop-visuals-long') return [LONG_SLIDER]
  if (name === 'shop-visuals-long-full') return [{ ...LONG_SLIDER, height: 'full' }]
  if (name === 'shop-visuals-single') return [oneSlide(VISUALS_SLIDER)]
  if (name === 'shop-visuals-single-full') return [{ ...oneSlide(VISUALS_SLIDER), height: 'full' }]
  if (name === 'hero-slider') return [SLIDER, CATEGORIES]
  if (name === 'new-arrivals') return [NEW_ARRIVALS]
  return null
}
