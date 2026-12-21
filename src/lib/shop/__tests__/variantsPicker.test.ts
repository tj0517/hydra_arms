/**
 * HA-3.15 — variant picker: clothing size order, numeric guard, no SKU fallback;
 * plus the Polish plural forms of the mobile filter sheet button.
 *
 * Run: npx tsx --test src/lib/shop/__tests__/variantsPicker.test.ts
 * (also part of `npm run test:unit`).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { sortForPicker, pickerLabel } from '../variants';
import { pluralResults, pluralProducts } from '../plural';

const members = (labels: (string | null)[]) => labels.map((l, i) => ({ id: i + 1, variant_label: l }));
const order = (labels: (string | null)[]) => sortForPicker(members(labels)).map(m => m.variant_label);

describe('sortForPicker (HA-3.15)', () => {
  test('clothing sizes: XS, S, M, L, XL, XXL', () => {
    assert.deepEqual(order(['XL', 'L', 'M', 'S', 'XXL', 'XS']), ['XS', 'S', 'M', 'L', 'XL', 'XXL']);
  });
  test('3XL after XXL, XXS before XS, case and spaces ignored', () => {
    assert.deepEqual(order(['3XL', 'xl', ' M ', 'XXS', 'XXL', 'XS']), ['XXS', 'XS', ' M ', 'xl', 'XXL', '3XL']);
  });
  test('guard: numeric sizes ascending (already true on main)', () => {
    assert.deepEqual(order(['44', '40', '42']), ['40', '42', '44']);
  });
  test('unlabelled members last', () => {
    assert.deepEqual(order([null, 'L', 'S']), ['S', 'L', null]);
  });
  test('a group that is not all clothing sizes keeps the natural label order', () => {
    assert.deepEqual(order(['5,5 mm', '4,5 mm']), ['4,5 mm', '5,5 mm']);
    assert.deepEqual(order(['M', 'Uniwersalny', 'L']), ['L', 'M', 'Uniwersalny']);
  });
});

describe('pickerLabel (HA-3.15)', () => {
  test('a variant without a label shows no SKU', () => {
    const p = { id: 7, sku: 'SPECHURT-48827-2', variant_label: null };
    const label = pickerLabel(p);
    assert.ok(!label.includes('SPECHURT'), label);
    assert.ok(!label.includes(p.sku), label);
    assert.equal(label, 'Wariant 7');
  });
  test('the label wins when present', () => {
    assert.equal(pickerLabel({ id: 7, variant_label: 'XL' }), 'XL');
  });
});

describe('pluralResults — „Pokaż N wyników” (HA-3.15)', () => {
  test('forms 0, 1, 2, 5, 12, 22, 902', () => {
    assert.deepEqual(
      [0, 1, 2, 5, 12, 22, 902].map(pluralResults),
      ['0 wyników', '1 wynik', '2 wyniki', '5 wyników', '12 wyników', '22 wyniki', '902 wyniki'],
    );
  });
  test('teens 12–14 and 3, 4, 24', () => {
    assert.deepEqual([3, 4, 13, 14, 24].map(pluralResults), ['3 wyniki', '4 wyniki', '13 wyników', '14 wyników', '24 wyniki']);
  });
  test('the toolbar count keeps its product forms', () => {
    assert.deepEqual([1, 2, 5].map(pluralProducts), ['1 produkt', '2 produkty', '5 produktów']);
  });
});
