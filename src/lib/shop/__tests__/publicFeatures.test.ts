/**
 * HA-3.15 — supplier parameters hidden from the product page table.
 *
 * Run: npx tsx --test src/lib/shop/__tests__/publicFeatures.test.ts
 * (also part of `npm run test:unit`).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { HIDDEN_FEATURE_KEYS, publicFeatureEntries } from '../publicFeatures';
import { SOURCE_PARAM, SUPPLIER_LABEL, supplierSkuParam, type Supplier } from '../../../../xml-integration/bl-match-key';

describe('publicFeatureEntries (HA-3.15)', () => {
  test('drops the four supplier parameters, keeps the rest in order', () => {
    const rows = publicFeatureEntries({
      Kolor: 'Coyote', 'SKU Kolba': 'K1', 'SKU Sharg': 'S1', 'SKU Spechurt': '48827-2', 'Źródło opisu': 'Spechurt', Materiał: 'Nylon',
    });
    assert.deepEqual(rows, [['Kolor', 'Coyote'], ['Materiał', 'Nylon']]);
  });
  test('case and surrounding spaces do not let a parameter through', () => {
    assert.deepEqual(publicFeatureEntries({ ' sku spechurt ': 'x', 'ŹRÓDŁO OPISU': 'y' }), []);
  });
  test('empty / null features', () => {
    assert.deepEqual(publicFeatureEntries(null), []);
    assert.deepEqual(publicFeatureEntries({}), []);
  });
  test('the list covers every supplier parameter the import writes', () => {
    const written = [SOURCE_PARAM, ...(Object.keys(SUPPLIER_LABEL) as Supplier[]).map(supplierSkuParam)];
    for (const k of written) assert.ok(HIDDEN_FEATURE_KEYS.includes(k), `${k} missing from HIDDEN_FEATURE_KEYS`);
  });
});
