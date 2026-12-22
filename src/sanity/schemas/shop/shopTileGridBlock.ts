import { defineField, defineType } from 'sanity'

export const shopTileGridBlock = defineType({
  name: 'shopTileGridBlock',
  title: 'Siatka kafelków',
  type: 'object',
  fields: [
    defineField({
      name: 'heading',
      title: 'Nagłówek',
      type: 'string',
    }),
    defineField({
      name: 'subtitle',
      title: 'Podtytuł',
      type: 'string',
    }),
    defineField({
      name: 'tiles',
      title: 'Kafelki',
      type: 'array',
      of: [
        {
          type: 'object',
          fields: [
            defineField({ name: 'label', title: 'Etykieta', type: 'string' }),
            defineField({ name: 'description', title: 'Opis (opcjonalnie)', type: 'string' }),
            defineField({
              name: 'image',
              title: 'Zdjęcie',
              type: 'image',
              options: { hotspot: true },
              description: 'Tylko wygląd „Zdjęcie”.',
            }),
            defineField({
              name: 'icon',
              title: 'Rysunek techniczny',
              type: 'image',
              options: { accept: 'image/svg+xml,image/png' },
              description: 'Tylko wygląd „Rysunek”: biały rysunek techniczny na przezroczystym tle (PNG lub SVG, ok. 1000×1000).',
            }),
            defineField({
              name: 'background',
              title: 'Tło kafelka',
              type: 'image',
              options: { hotspot: true },
              // Used only by the removed "Ikona" look. Kept hidden: without the field Studio would
              // report the stored images as unknown data (HA-3.20).
              hidden: true,
            }),
            defineField({
              name: 'link',
              title: 'Link',
              type: 'string',
              description: 'Np. /sklep?category=pistolety lub /sklep/marka/glock',
            }),
            defineField({
              name: 'tag',
              title: 'Etykieta (zielona)',
              type: 'string',
              description: 'Tylko wygląd „Rysunek”: mała zielona etykieta w ramce nad tytułem, np. Optyka.',
            }),
            defineField({
              name: 'ctaText',
              title: 'Tekst przycisku',
              type: 'string',
              description: 'Tylko wygląd „Rysunek”, np. Zobacz produkty. Cały kafelek prowadzi do pola „Link”, także bez przycisku.',
            }),
          ],
          preview: {
            select: { title: 'label', subtitle: 'link', image: 'image', icon: 'icon' },
            prepare({ title, subtitle, image, icon }) {
              return { title: title || '(bez etykiety)', subtitle, media: icon ?? image }
            },
          },
        },
      ],
    }),
    defineField({
      name: 'variant',
      title: 'Wygląd kafelków',
      type: 'string',
      options: {
        list: [
          { title: 'Zdjęcie — etykieta na dole zdjęcia', value: 'photo' },
          // Value of the removed "Ikona" look, on purpose: grids saved with it become "Rysunek" (HA-3.20).
          { title: 'Rysunek — duży rysunek techniczny jak na stronie O nas', value: 'icon' },
        ],
        layout: 'radio',
      },
      initialValue: 'photo',
    }),
    defineField({
      name: 'columns',
      title: 'Liczba kolumn',
      type: 'string',
      options: {
        list: [
          { title: '2 kolumny', value: '2' },
          { title: '3 kolumny', value: '3' },
          { title: '4 kolumny', value: '4' },
          { title: '5 kolumn', value: '5' },
        ],
        layout: 'radio',
      },
      initialValue: '4',
    }),
  ],
  preview: {
    select: { title: 'heading', tiles: 'tiles' },
    prepare({ title, tiles }) {
      return {
        title: `Siatka: ${title || '(bez nagłówka)'}`,
        subtitle: `${tiles?.length ?? 0} kafelków`,
      }
    },
  },
})
