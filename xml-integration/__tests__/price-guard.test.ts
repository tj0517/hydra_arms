/**
 * HA-3.01 — price guard: a product without a purchase price in the feed never gets a selling
 * price from the feed (gross price fallback) or a silent 0 from the sync.
 *
 *   - computeSellingPrice: no purchase price → price 0 + priceReview (was: feed gross price)
 *   - import payload (toBLProduct): selling price 0 and the import-owned `price_review` tag;
 *     a record another supplier prices (own purchase group > 0, HA-2.39) is left alone
 *   - sync (runSyncCore): no selling price written at all for such a product — an old fallback
 *     price in BL is not refreshed; the import clears it and tags the record
 *   - the tag name is the one the shop's publish gate refuses (src/lib/shop/publishGate.ts)
 *
 * Decisions tj 2026-12-08: option A (import tags + 0, sync never writes a fallback price),
 * option a (only a purchase price in the feed releases the product).
 *
 * Runner: npx tsx --test xml-integration/__tests__/price-guard.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSellingPrice, expectedSalePrice, MarginTally } from '../margin';
import { runSyncCore, toBLProduct, type SyncDeps, type WriteEnv } from '../bl-write';
import { IMPORT_OWNED_TAGS, TAG_PRICE_REVIEW, mergeImportTags } from '../import-tags';
import { TAG_PRICE_REVIEW as SHOP_TAG_PRICE_REVIEW } from '../../src/lib/shop/publishGate';
import type { NormalizedProduct } from '../types';
import type { PurchaseGroups } from '../shared-pricing';

const SALE = 104511;
const PURCHASE = 104512;
const OWN: PurchaseGroups = { kolba: 201, sharg: 202, spechurt: 203 };
const env: WriteEnv = { inventoryId: 119068, priceGroup: SALE, priceGroupPurchase: PURCHASE, warehouse: 'bl_1', markupPct: 30 };
const margin = { pct: 30, source: 'env' as const };

function product(over: Partial<NormalizedProduct> = {}): NormalizedProduct {
  return {
    connector: 'kolba', connector_product_id: 'K1', connector_sku: '100-200', ean: '5901234567893', brand: null, name: 'Latarka',
    description_html: null, short_description: null, features: {}, price_gross: 199, price_net: 161.79, tax_rate: 23,
    price_purchase: null, price_compare: null, stock: 3, weight_g: null, images: [], supplier_category_id: null,
    supplier_category_name: null, has_variants: false, variants: [],
    _hints: { requires_license: false, age_restricted: false, pickup_only: false }, source_url: null, raw_connector_category: null,
    ...over,
  };
}

const identity = { sku: 'KOLBA-100-200', features: {} };

// ── Price ─────────────────────────────────────────────────────────────────────

test('RED PROOF price: no purchase price → no feed price (0) and a review, never the feed gross price', () => {
  const r = computeSellingPrice(product({ price_purchase: null, price_gross: 199 }), 30);
  assert.equal(r.price, 0, 'before HA-3.01 the feed gross price 199 was the selling price');
  assert.equal(r.priceReview, true);
  assert.deepEqual(computeSellingPrice(product({ price_purchase: 0, price_gross: 0 }), 30), { price: 0, priceReview: true });
  assert.deepEqual(computeSellingPrice(product({ price_purchase: 100 }), 30), { price: 130, priceReview: false });
});

test('audit expectation follows the guard: no purchase price → expected 0, in review', () => {
  const e = expectedSalePrice({ price_purchase: null, price_gross: 199 }, 30, '45');
  assert.equal(e.price, 0);
  assert.equal(e.priceReview, true);
});

// ── Import payload ────────────────────────────────────────────────────────────

test('RED PROOF import: no purchase price → selling price 0 and the `price_review` tag in the payload', () => {
  const r = toBLProduct(product(), env, 1, ['auto', 'approved'], identity, margin);
  assert.equal((r.product.prices as Record<string, number>)[SALE], 0, 'before HA-3.01: 199 (feed gross)');
  assert.equal(r.priceReview, true);
  assert.deepEqual(r.product.tags, ['auto', 'approved', TAG_PRICE_REVIEW]);
  assert.equal((r.product.prices as Record<string, number>)[PURCHASE], undefined, 'no purchase price invented');
});

test('import: with a purchase price → normal markup price, no review tag; a stale BL `price_review` is dropped on merge', () => {
  const tags = mergeImportTags(['approved', TAG_PRICE_REVIEW], ['auto']);
  assert.deepEqual(tags, ['approved', 'auto'], 'price_review is import-owned: refreshed, never kept from BL');
  const r = toBLProduct(product({ price_purchase: 100 }), env, 1, tags, identity, margin);
  assert.equal((r.product.prices as Record<string, number>)[SALE], 130);
  assert.equal(r.priceReview, false);
  assert.deepEqual(r.product.tags, ['approved', 'auto']);
});

test('import, own purchase groups: the old fallback price in BL is overwritten with 0 (caught at the next night)', () => {
  const current = { [SALE]: 199, [PURCHASE]: 0 };
  const r = toBLProduct(product(), { ...env, purchaseGroups: OWN }, 1, ['auto', 'approved'], identity, margin, { supplier: 'kolba', currentPrices: current });
  assert.equal((r.product.prices as Record<string, number>)[SALE], 0);
  assert.ok((r.product.tags as string[]).includes(TAG_PRICE_REVIEW));
});

test('import, own purchase groups: another supplier prices the record (its own purchase group > 0) → selling price and tags left to it', () => {
  const current = { [SALE]: 260, [PURCHASE]: 200, [OWN.sharg]: 200 };
  const r = toBLProduct(product(), { ...env, purchaseGroups: OWN }, 1, ['auto', 'approved'], identity, margin, { supplier: 'kolba', currentPrices: current });
  assert.equal((r.product.prices as Record<string, number>)[SALE], 260, 'Sharg\'s price kept');
  assert.equal(r.priceReview, false);
  assert.equal((r.product.tags as string[]).includes(TAG_PRICE_REVIEW), false);
});

// ── Sync ──────────────────────────────────────────────────────────────────────

test('RED PROOF sync: no purchase price → no selling price written; the record\'s price is not refreshed with the feed gross price', async () => {
  const prices: Record<string, number> = { [SALE]: 0 };
  const writes: Array<Record<string, Record<string, number>>> = [];
  const lines: string[] = [];
  const deps: SyncDeps = {
    getProductsList: async (_i, page = 1): Promise<Record<string, { ean: string; sku: string; stock?: Record<string, number> }>> =>
      (page > 1 ? {} : { '700': { ean: '5901234567893', sku: 'KOLBA-100-200', stock: { bl_1: 1 } } }),
    getProductsData: async () => ({ '700': { sku: 'KOLBA-100-200', text_fields: { name: 'x', features: { 'SKU Kolba': '100-200' } }, prices: { ...prices } } }),
    updateStock: async (_i, p) => ({ counter: Object.keys(p).length, warnings: {} }),
    updatePrices: async (_i, p) => { writes.push(p); return { counter: Object.keys(p).length, warnings: {} }; },
    sleep: async () => undefined,
    rateLimitMs: 0,
    marginKey: null,
    log: (l) => lines.push(l),
    warn: (l) => lines.push(l),
    tally: new MarginTally(() => undefined),
  };
  const { plan } = await runSyncCore([product()], 'kolba', env, deps);
  assert.equal(plan.matched, 1);
  assert.deepEqual(writes, [], 'before HA-3.01: { 700: { 104511: 199 } }');
  assert.equal(plan.priceReview, 1);
  assert.ok(lines.some((l) => /1 products have no purchase price in the feed — selling price NOT written/.test(l)), lines.join('\n'));
});

// ── Tag ───────────────────────────────────────────────────────────────────────

test('`price_review` is import-owned and is exactly the tag the shop gate refuses', () => {
  assert.equal(TAG_PRICE_REVIEW, 'price_review');
  assert.equal(TAG_PRICE_REVIEW, SHOP_TAG_PRICE_REVIEW);
  assert.ok(IMPORT_OWNED_TAGS.has(TAG_PRICE_REVIEW));
});
