import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shopTileGridBlock } from '../../../sanity/schemas/shop/shopTileGridBlock'

// HA-3.20: Studio rejects a stored value that is not on the list, which would block publishing the shop page.
test('tile look: "icon" stored by the removed "Ikona" look is the value of "Rysunek"', () => {
  const variant = shopTileGridBlock.fields.find(f => f.name === 'variant') as unknown as { options: { list: Array<{ title: string; value: string }> } }
  assert.deepEqual(variant.options.list.map(o => [o.value, o.title.split(' ')[0]]), [['photo', 'Zdjęcie'], ['icon', 'Rysunek']])
})
