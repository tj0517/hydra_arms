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
import { loadSizeFieldConfig } from '../../../../xml-integration/variant-fields';
import type { ProductType } from '../../supabase/types';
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
  let categoriesWritten = 0;
  const deps: ShopSyncDeps = {
    inventoryId: 119068,
    getCategories: async () => CATS,
    getProductsList: async (_inv, page) => (page === 1 ? Object.fromEntries(Object.keys(catalogue).map((id) => [id, {}])) : {}),
    getProductsData: async (_inv, ids) => Object.fromEntries(ids.filter((id) => catalogue[id]).map((id) => [id, catalogue[id]])),
    upsertCategories: async () => { categoriesWritten++; return null; },
    upsertProducts: async (rows) => { written.push(...rows); return null; },
    revalidate: () => { revalidated++; },
    variantFields: { kind: 'off' },
    readProductTypes: async () => new Map(),
    ...over,
  };
  return { deps, written, revalidated: () => revalidated, categoriesWritten: () => categoriesWritten };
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

// ── HA-3.04: variant groups from the BL extra fields ─────────────────────────

const CATS_V: BLCategory[] = [
  ...CATS,
  { category_id: 20, name: '01. Broń palna', parent_id: 0 },
  { category_id: 21, name: 'Karabinki', parent_id: 20 },
];
const ON = loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: '202' });

function variant(id: number, group: string | null, label: string | null, opts: { tags?: string[]; category?: number; langSuffix?: boolean } = {}): BLProductDetail {
  const p = product(id, opts.tags ?? ['approved'], 100 + id);
  const tf: Record<string, unknown> = { name: `Produkt ${id}` };
  const sfx = opts.langSuffix ? '|pl' : '';
  if (group !== null) tf[`extra_field_201${sfx}`] = group;
  if (label !== null) tf[`extra_field_202${sfx}`] = label;
  return { ...p, category_id: opts.category ?? 11, text_fields: tf } as unknown as BLProductDetail;
}

const groupOf = (rows: ShopProductRow[]) => Object.fromEntries(rows.map((r) => [r.id, r.variant_group]));

describe('runShopSync — variant groups (HA-3.04)', () => {
  const catalogue = () => ({
    '1': variant(1, 'sharg-100', 'S'),
    '2': variant(2, ' sharg-100 ', 'M', { langSuffix: true }),
    '3': variant(3, 'sharg-100', 'L'),
    '4': variant(4, null, null),
    '5': variant(5, 'mixed-permit', '4,5 mm'),
    '6': variant(6, 'mixed-permit', '5,5 mm', { tags: ['approved', 'permit'] }),
  });

  test('both IDs unset → every row has variant_group/label null, other columns as before', async () => {
    const off = mockDeps(catalogue());
    const res = await runShopSync(off.deps);
    assert.equal(res.ok, true);
    assert.deepEqual(groupOf(off.written), { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null });
    assert.ok(off.written.every((r) => r.variant_label === null));
    assert.ok(res.log.some((l) => l.startsWith('variant groups: off')));
    // the same catalogue with the IDs set differs only in the two variant columns
    const on = mockDeps(catalogue(), { variantFields: ON });
    await runShopSync(on.deps);
    const strip = (rows: ShopProductRow[]) => rows.map((r) => {
      const rest: Partial<ShopProductRow> = { ...r };
      delete rest.variant_group; delete rest.variant_label; delete rest.synced_at;
      return rest;
    });
    assert.deepEqual(strip(on.written), strip(off.written));
  });

  test('exactly one ID set → the sync refuses before any write (red proof: env)', async () => {
    for (const env of [{ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201' }, { BASELINKER_EXTRA_FIELD_VARIANT_LABEL: '202' }, { BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: 'x' }]) {
      const m = mockDeps(catalogue(), { variantFields: loadSizeFieldConfig(env) });
      const res = await runShopSync(m.deps);
      assert.equal(res.ok, false, JSON.stringify(env));
      if (!res.ok) assert.match(res.error, /^Variant fields: BASELINKER_EXTRA_FIELD_VARIANT_/);
      assert.equal(m.written.length, 0);
      assert.equal(m.categoriesWritten(), 0);
      assert.equal(m.revalidated(), 0);
    }
  });

  test('both set → group and label from text_fields (trimmed, language-suffixed key read too)', async () => {
    const m = mockDeps(catalogue(), { variantFields: ON });
    const res = await runShopSync(m.deps);
    assert.equal(res.ok, true);
    const byId = Object.fromEntries(m.written.map((r) => [r.id, [r.variant_group, r.variant_label]]));
    assert.deepEqual(byId[1], ['sharg-100', 'S']);
    assert.deepEqual(byId[2], ['sharg-100', 'M']);
    assert.deepEqual(byId[3], ['sharg-100', 'L']);
    assert.deepEqual(byId[4], [null, null]);
  });

  test('mixed-group safeguard: permit / no permit → all products of the group ungrouped, warning names group and ids (red proof: safeguard)', async () => {
    const m = mockDeps(catalogue(), { variantFields: ON });
    const res = await runShopSync(m.deps);
    assert.equal(res.ok, true);
    assert.deepEqual(groupOf(m.written), { 1: 'sharg-100', 2: 'sharg-100', 3: 'sharg-100', 4: null, 5: null, 6: null });
    assert.ok(res.log.some((l) => l.startsWith('warning: variant group "mixed-permit" mixed (requires_license, pickup_only, age_min) → not grouped; products 5, 6')), res.log.join('\n'));
    assert.ok(res.log.includes('variant groups: 1 grouped (3 products), 1 mixed → not grouped'), res.log.join('\n'));
  });

  test('mixed by age_18 only, by section 01/02 only, by admin product_type only → each ungrouped', async () => {
    const cases: Array<[string, Record<string, BLProductDetail>, Map<number, ProductType>]> = [
      ['age_min', { '7': variant(7, 'g-a', 'A'), '8': variant(8, 'g-a', 'B', { tags: ['approved', 'age_18'] }) }, new Map()],
      ['section 01/02', { '7': variant(7, 'g-a', 'A'), '8': variant(8, 'g-a', 'B', { category: 21 }) }, new Map()],
      ['pickup_only', { '7': variant(7, 'g-a', 'A'), '8': variant(8, 'g-a', 'B') }, new Map<number, ProductType>([[8, 'pickup_only']])],
    ];
    for (const [what, cat, types] of cases) {
      const m = mockDeps(cat, { variantFields: ON, getCategories: async () => CATS_V, readProductTypes: async () => types });
      const res = await runShopSync(m.deps);
      assert.equal(res.ok, true);
      assert.deepEqual(groupOf(m.written), { 7: null, 8: null }, what);
      assert.ok(res.log.some((l) => l.includes('variant group "g-a" mixed') && l.includes(what)), `${what}: ${res.log.join(' | ')}`);
    }
  });

  test('a homogeneous permit group stays grouped; product_type read failure stops the sync before writes', async () => {
    const cat = { '7': variant(7, 'g-p', 'A', { tags: ['approved', 'permit'] }), '8': variant(8, 'g-p', 'B', { tags: ['approved', 'permit'] }) };
    const ok = mockDeps(cat, { variantFields: ON });
    await runShopSync(ok.deps);
    assert.deepEqual(groupOf(ok.written), { 7: 'g-p', 8: 'g-p' });
    const bad = mockDeps(cat, { variantFields: ON, readProductTypes: async () => 'boom' });
    const res = await runShopSync(bad.deps);
    assert.equal(res.ok, false);
    assert.equal(bad.written.length, 0);
  });
});

// ── HA-3.04: the BL mock fixtures (src/lib/baselinker/fixtures) through the real client ─────
// The seed (supabase/seed.sql, 315001..315005) holds exactly the variant columns asserted here,
// so the Playwright listing/group tests run on what this sync writes.

describe('runShopSync on the BL mock fixtures — variant groups (HA-3.04)', () => {
  async function fixtureSync(env: Record<string, string>) {
    process.env.BASELINKER_MOCK = 'true';
    const bl = await import('../../baselinker/client');
    const m = mockDeps({}, {
      inventoryId: bl.INVENTORY_ID,
      getCategories: bl.getCategories,
      getProductsList: bl.getProductsList,
      getProductsData: bl.getProductsData,
      variantFields: loadSizeFieldConfig(env),
    });
    const res = await runShopSync(m.deps);
    return { res, byId: new Map(m.written.map((r) => [r.id, r])) };
  }
  const FIELDS = { BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '33140', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: '33141' };

  test('group of 3 kept, mixed permit group dissolved with a warning, every other fixture ungrouped (red proof: safeguard)', async () => {
    const { res, byId } = await fixtureSync(FIELDS);
    assert.equal(res.ok, true, res.ok ? '' : res.error);
    for (const [id, label] of [[315001, 'S'], [315002, 'M'], [315003, 'L']] as const) {
      assert.equal(byId.get(id)?.variant_group, 'Kurtka Żbik softshell', `${id}`);
      assert.equal(byId.get(id)?.variant_label, label);
    }
    assert.equal(byId.get(315004)?.variant_group, null);
    assert.equal(byId.get(315005)?.variant_group, null);
    assert.equal(byId.get(315004)?.variant_label, '4,5 mm');
    assert.equal(byId.get(315005)?.variant_label, '5,5 mm');
    assert.equal(byId.get(315005)?.requires_license, true);
    assert.ok(res.log.includes('warning: variant group "wiatrowka-test-mix" mixed (requires_license, pickup_only, age_min) → not grouped; products 315004, 315005'), res.log.join('\n'));
    const others = [...byId.values()].filter((r) => r.id < 315001 || r.id > 315005);
    assert.ok(others.length >= 26);
    assert.ok(others.every((r) => r.variant_group === null));
  });

  test('IDs unset → the same fixtures sync with no groups at all', async () => {
    const { res, byId } = await fixtureSync({});
    assert.equal(res.ok, true);
    assert.ok([...byId.values()].every((r) => r.variant_group === null && r.variant_label === null));
  });
});
