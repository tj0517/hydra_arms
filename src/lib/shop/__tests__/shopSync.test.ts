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
import { buildSyncFailureAlert, deliverOpsAlert, getOpsAlertMockCount, resetOpsAlertMockCount, type DeliverDeps } from '../../alerts/opsAlert';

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

// ── Error path: the ops alert (HA-3.01) ─────────────────────────────────────

/** The route's onFailure with the alert sender in mock mode (RESEND_MOCK=true), as in the shop tests. */
const mockAlert = (warnings: string[] = []) => async (error: string) => {
  await deliverOpsAlert(buildSyncFailureAlert(error), {
    mock: true, env: {}, warn: (l) => warnings.push(l),
    send: async () => { throw new Error('mock mode must not send'); },
  });
};

describe('runShopSync — alert on failure (HA-3.01)', () => {
  test('RED PROOF: a forced BL error → result not ok (route: 500) and the mock e-mail counter = 1', async () => {
    resetOpsAlertMockCount();
    const m = mockDeps({ '1': product(1, ['approved'], 120) }, {
      getProductsData: async () => { throw new Error('BaseLinker error: ERROR_BLOCKED_TOKEN — rate limited'); },
      onFailure: mockAlert(),
    });
    const res = await runShopSync(m.deps);
    assert.equal(res.ok, false);
    assert.match(res.ok ? '' : res.error, /ERROR_BLOCKED_TOKEN/);
    assert.equal(getOpsAlertMockCount(), 1);
    assert.equal(m.revalidated(), 0, 'cache not busted on a failed sync');
  });

  test('a Supabase write error alerts once too; a successful sync sends none', async () => {
    resetOpsAlertMockCount();
    await runShopSync(mockDeps({ '1': product(1, ['approved'], 120) }, { onFailure: mockAlert() }).deps);
    assert.equal(getOpsAlertMockCount(), 0, 'success → no alert');
    await runShopSync(mockDeps({ '1': product(1, ['approved'], 120) }, { upsertProducts: async () => 'permission denied for table shop_products', onFailure: mockAlert() }).deps);
    assert.equal(getOpsAlertMockCount(), 1);
  });

  test('the alert text carries no URL and no credential, even when the error quotes them', () => {
    const a = buildSyncFailureAlert('BaseLinker HTTP error at https://api.baselinker.com/connector.php?token=FAKE-TOKEN-1', new Date('2026-12-08T02:00:00Z'));
    assert.doesNotMatch(a.subject + a.text, /http|key|token/i);
    assert.match(a.text, /status: 500/);
    assert.match(a.text, /czas \(UTC\): 2026-12-08T02:00:00\.000Z/);
  });

  test('real mode: missing ALERT_EMAIL_TO / ALERT_EMAIL_FROM only warn — nothing sent, no throw', async () => {
    const warnings: string[] = [];
    let sends = 0;
    const deps: DeliverDeps = { mock: false, env: { ALERT_EMAIL_FROM: 'alarm@example.test' }, warn: (l) => warnings.push(l), send: async () => { sends++; return { error: null }; } };
    assert.equal(await deliverOpsAlert(buildSyncFailureAlert('x'), deps), 'skipped');
    assert.equal(sends, 0);
    assert.match(warnings.join('\n'), /ALERT_EMAIL_TO not set/);
  });

  test('real mode: from ALERT_EMAIL_FROM to ALERT_EMAIL_TO; a Resend error or a throw only warns', async () => {
    const sent: Array<{ from: string; to: string }> = [];
    const warnings: string[] = [];
    const env = { ALERT_EMAIL_TO: 'ops@example.test', ALERT_EMAIL_FROM: 'Hydra alarm <alarm@example.test>', RESEND_FROM_EMAIL: 'zamowienia@example.test' };
    const ok: DeliverDeps = { mock: false, env, warn: (l) => warnings.push(l), send: async (m) => { sent.push(m); return { error: null }; } };
    assert.equal(await deliverOpsAlert(buildSyncFailureAlert('x'), ok), 'sent');
    assert.deepEqual(sent.map((m) => [m.from, m.to]), [['Hydra alarm <alarm@example.test>', 'ops@example.test']], 'RESEND_FROM_EMAIL is not used');
    assert.equal(await deliverOpsAlert(buildSyncFailureAlert('x'), { ...ok, send: async () => ({ error: { message: 'domain not verified' } }) }), 'failed');
    assert.equal(await deliverOpsAlert(buildSyncFailureAlert('x'), { ...ok, send: async () => { throw new Error('network down'); } }), 'failed');
    assert.equal(warnings.length, 2);
  });
});
