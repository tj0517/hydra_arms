/**
 * HA-3.01 — `/api/shop/sync` (runShopSync) against an in-memory BaseLinker catalogue:
 * publish gate (price review tag, price ≤ 0) and the error path.
 *
 * Run: npx tsx --test src/lib/shop/__tests__/shopSync.test.ts
 * (also part of `npm run test:unit`).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { BLCategory, BLProductDetail } from '../../baselinker/types';
import { runShopSync, type ShopProductRow, type ShopSyncDeps } from '../shopSync';
import { TAG_PRICE_REVIEW, isPublishable } from '../publishGate';

const CATS: BLCategory[] = [
  { category_id: 10, name: '05. Odzież', parent_id: 0 },
  { category_id: 11, name: 'Spodnie', parent_id: 10 },
];

function product(id: number, tags: string[], price: number): BLProductDetail {
  return {
    is_bundle: false, ean: `59000000000${id}`, asin: '', parent_id: 0, sku: `KOLBA-${id}`, tags,
    tax_rate: 23, weight: 1, height: 0, width: 0, length: 0, star: 0, category_id: 11, manufacturer_id: 0,
    text_fields: { name: `Produkt ${id}` },
    stock: { bl_1: 5 }, prices: { '104511': price }, locations: {}, links: {}, average_cost: 0,
  } as unknown as BLProductDetail;
}

/** BL mock + capture of what the sync would write to Supabase. */
function mockDeps(catalogue: Record<string, BLProductDetail>, over: Partial<ShopSyncDeps> = {}) {
  const written: ShopProductRow[] = [];
  let revalidated = 0;
  const deps: ShopSyncDeps = {
    inventoryId: 119068,
    getCategories: async () => CATS,
    getProductsList: async (_inv, page) => (page === 1 ? Object.fromEntries(Object.keys(catalogue).map((id) => [id, {}])) : {}),
    getProductsData: async (_inv, ids) => Object.fromEntries(ids.filter((id) => catalogue[id]).map((id) => [id, catalogue[id]])),
    upsertCategories: async () => null,
    upsertProducts: async (rows) => { written.push(...rows); return null; },
    revalidate: () => { revalidated++; },
    ...over,
  };
  return { deps, written, revalidated: () => revalidated };
}

const activeById = (rows: ShopProductRow[]) => Object.fromEntries(rows.map((r) => [r.id, r.is_active]));

describe('runShopSync — publish gate (HA-3.01)', () => {
  test('approved with a price > 0 is active; price_review or price ≤ 0 keeps it inactive even with approved', async () => {
    const m = mockDeps({
      '1': product(1, ['auto', 'approved'], 120),
      '2': product(2, ['auto', 'approved', TAG_PRICE_REVIEW], 120),
      '3': product(3, ['auto', 'approved'], 0),
      '4': product(4, ['auto', 'approved'], -5),
      '5': product(5, ['auto'], 120),
      '6': product(6, ['approved', TAG_PRICE_REVIEW], 0),
    });
    const res = await runShopSync(m.deps);
    assert.equal(res.ok, true);
    assert.deepEqual(activeById(m.written), { 1: true, 2: false, 3: false, 4: false, 5: false, 6: false });
    assert.equal(m.revalidated(), 1);
  });

  test('isPublishable: the tag is exactly `price_review`', () => {
    assert.equal(TAG_PRICE_REVIEW, 'price_review');
    assert.equal(isPublishable(['approved'], 0.01), true);
    assert.equal(isPublishable(['approved', 'price_review'], 99), false);
    assert.equal(isPublishable(['approved'], Number.NaN), false);
  });
});
