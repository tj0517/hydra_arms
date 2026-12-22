import { defineArrayMember, defineField, defineType } from 'sanity'
import { heroSlideCountRule } from './heroSliderRules'

/**
 * Hero slider at the top of /sklep (HA-2.44): replaces the video header when present.
 * 2–3 slides, manual navigation only.
 * Separate from shopBannerBlock, which stays unchanged.
 */
export const shopHeroSliderBlock = defineType({
  name: 'shopHeroSliderBlock',
  title: 'Slider (góra strony)',
  type: 'object',
  fields: [
    defineField({
      name: 'height',
      title: 'Wysokość slidera',
      type: 'string',
      options: {
        list: [
          { title: 'Pełny ekran', value: 'full' },
          { title: '¾ ekranu', value: 'three-quarters' },
          { title: 'Połowa ekranu', value: 'half' },
          { title: 'Kompaktowy', value: 'compact' },
        ],
        layout: 'radio',
      },
      initialValue: 'three-quarters',
      description: 'Bez wyboru slider zajmuje ¾ ekranu.',
    }),
    defineField({
      name: 'slides',
      title: 'Slajdy',
      type: 'array',
      description: 'Slider zastępuje wideo na górze strony sklepu (bez względu na miejsce na liście sekcji). Od 2 do 3 slajdów. Klient przewija je ręcznie (strzałki, kropki, przesunięcie palcem) — bez automatycznego przewijania.',
      validation: Rule => Rule.custom(slides => heroSlideCountRule(slides)),
      of: [
        defineArrayMember({
          type: 'object',
          name: 'heroSlide',
          title: 'Slajd',
          fields: [
            defineField({
              name: 'image',
              title: 'Zdjęcie — komputer',
              type: 'image',
              options: { hotspot: true },
              description: 'Kadr na całą szerokość ekranu. Zalecany rozmiar zależy od wysokości slidera: pełny ekran ok. 2880×1800, ¾ ekranu ok. 2880×1350, połowa ok. 2880×1040, kompaktowy ok. 2880×800; górne ~90 px przykrywa przezroczysty pasek menu. Ustaw punkt centralny (hotspot) na najważniejszym miejscu zdjęcia.',
              validation: Rule => Rule.required(),
            }),
            defineField({
              name: 'mobileImage',
              title: 'Zdjęcie — telefon (opcjonalnie)',
              type: 'image',
              options: { hotspot: true },
              description: 'Osobny kadr na telefon: pełny ekran ok. 1080×2300, ¾ ekranu ok. 1080×1750, połowa ok. 1080×1270, kompaktowy ok. 1080×1040. Bez niego telefon pokaże zdjęcie z komputera przycięte wokół punktu centralnego.',
            }),
            defineField({ name: 'heading', title: 'Nagłówek', type: 'string', validation: Rule => Rule.max(80) }),
            defineField({ name: 'subtitle', title: 'Podtytuł', type: 'string', validation: Rule => Rule.max(160) }),
            defineField({ name: 'ctaText', title: 'Tekst przycisku', type: 'string' }),
            defineField({
              name: 'ctaLink',
              title: 'Link przycisku',
              type: 'string',
              description: 'Ścieżka wewnętrzna (np. /sklep?cat=123) lub URL zewnętrzny.',
            }),
          ],
          preview: {
            select: { title: 'heading', subtitle: 'subtitle', media: 'image' },
            prepare({ title, subtitle, media }) {
              return { title: title || '(bez nagłówka)', subtitle, media }
            },
          },
        }),
      ],
    }),
  ],
  preview: {
    select: { slides: 'slides', media: 'slides.0.image' },
    prepare({ slides, media }) {
      const n = Array.isArray(slides) ? slides.length : 0
      return { title: 'Slider (góra strony)', subtitle: `${n} slajd${n === 1 ? '' : n < 5 && n > 1 ? 'y' : 'ów'}`, media }
    },
  },
})
