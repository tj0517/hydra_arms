/**
 * HA-3.02 — sizes of Sharg and Spechurt as separate BL records (xml-integration/size-records.ts,
 * importUpsert / planSync in bl-write.ts). Feed fragments: fixtures/size-feeds.ts (made-up values);
 * payloads of main: fixtures/main-import-payloads.json (generated from origin/main 85cd8a6).
 *
 * Runner: npx tsx --test xml-integration/__tests__/size-records.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

import { connectors } from '../connectors';
import { importUpsert, planSync, type ExistingRecord, type WriteEnv } from '../bl-write';
import { addToMatchIndex, blSku, dropAmbiguousEans, emptyMatchIndex, findBLMatch, planUpsert, type Supplier } from '../bl-match-key';
import { MarginTally } from '../margin';
import { filterProduct } from '../assortment-filter';
import { ASSORTMENT_RULES } from '../assortment-rules';
import {
  countSizeGroups,
  expandSizeRecords,
  forCategory,
  isFlattenedRecord,
  inheritTagsFor,
  loadSizeFieldConfig,
  planSizeMigration,
  sizePlanSummary,
  sizePlanTable,
  sizeSkuCollisions,
  sizeSectionLines,
  sizeSkuPart,
  sizeTextFields,
  withdrawalLines,
  type SizeFieldKeys,
} from '../size-records';
import type { NormalizedProduct } from '../types';
import { MULTI_SIZE_XML } from './fixtures/size-feeds';

const env: WriteEnv = { inventoryId: 119068, priceGroup: 1, priceGroupPurchase: 2, warehouse: 'bl_9', markupPct: 30 };
const resolved = { categoryId: 555, status: 'auto' as const, hydraNum: '13.1' };
const KEYS: SizeFieldKeys = { group: 'extra_field_201', label: 'extra_field_202' };

const parse = (s: 'sharg' | 'spechurt') => connectors[s].parse(MULTI_SIZE_XML[s]);
const sharg = parse('sharg');
const spechurt = parse('spechurt');

/** One import run on an in-memory BL catalogue — the per-product steps of runImport. */
function importRun(
  products: readonly NormalizedProduct[],
  supplier: Supplier,
  catalogue: Map<number, ExistingRecord> = new Map(),
  opts: { keys: SizeFieldKeys | null; inherit?: boolean } = { keys: KEYS, inherit: true },
) {
  const index = emptyMatchIndex();
  for (const [id, r] of catalogue) addToMatchIndex(index, id, r.ean, r.sku);
  const writes: Array<{ id?: number; product: Record<string, unknown>; feed: NormalizedProduct }> = [];
  let next = 10_000;
  for (const p of products) {
    const plan = planUpsert(findBLMatch(index, supplier, p.ean, p.connector_sku)?.id, catalogue);
    if (plan.kind === 'skip') continue;
    const existing = plan.kind === 'update' ? plan.existing : undefined;
    const inheritTags = opts.inherit ? inheritTagsFor(p, index, supplier, (id) => catalogue.get(id)?.tags) : undefined;
    const { product, identity } = importUpsert(p, supplier, env, resolved, existing, { keys: opts.keys, inheritTags });
    const id = plan.kind === 'update' ? plan.id : next++;
    if (plan.kind !== 'update') addToMatchIndex(index, id, identity.ean, identity.sku);
    catalogue.set(id, { tags: product.tags as string[], sku: identity.sku, ean: identity.ean, weight: product.weight as number, features: identity.features, prices: product.prices as Record<string, number>, textFields: product.text_fields });
    writes.push({ id: plan.kind === 'update' ? plan.id : undefined, product, feed: p });
  }
  return writes;
}

// ── Connectors → one upsert per size ─────────────────────────────────────────

test('RED PROOF sharg: a product with 3 sizes → 3 upserts, each with its own EAN, stock, price and SKU', () => {
  const writes = importRun(expandSizeRecords(sharg, 'sharg'), 'sharg').filter((w) => w.feed.connector_product_id === '200100');
  // before HA-3.02: 1 upsert, EAN of size S, stock = 2 + 6 + 0 = 8
  assert.equal(writes.length, 3);
  assert.deepEqual(writes.map((w) => w.product.sku), ['SHARG-200100-3', 'SHARG-200100-4', 'SHARG-200100-5']);
  assert.deepEqual(writes.map((w) => w.product.ean), ['5905247600011', '5905247600028', '5905247600035']);
  assert.deepEqual(writes.map((w) => w.product.stock), [{ bl_9: 2 }, { bl_9: 6 }, { bl_9: 0 }]);
  // selling price = the size's own purchase price + 30% (100 / 110 / 120), purchase group = that price
  assert.deepEqual(writes.map((w) => w.product.prices), [{ 1: 130, 2: 100 }, { 1: 143, 2: 110 }, { 1: 156, 2: 120 }]);
  assert.deepEqual(writes.map((w) => (w.product.text_fields as Record<string, unknown>).name), ['Kurtka polowa — S', 'Kurtka polowa — M', 'Kurtka polowa — L']);
  assert.deepEqual(writes.map((w) => w.product.weight), [0.9, 0.95, 1]);
});

test('RED PROOF spechurt: a product with 2 variants → 2 upserts; one variant → 1 size record (D5 A)', () => {
  const writes = importRun(expandSizeRecords(spechurt, 'spechurt'), 'spechurt');
  const of = (id: string) => writes.filter((w) => w.feed.connector_product_id === id);
  // before HA-3.02: 1 upsert for 30100, stock 10 (= 3 + 7)
  assert.equal(of('30100').length, 2);
  assert.deepEqual(of('30100').map((w) => [w.product.sku, w.product.ean, w.product.stock]), [
    ['SPECHURT-30100-27', '5905247600059', { bl_9: 3 }],
    ['SPECHURT-30100-28', '5905247600066', { bl_9: 7 }],
  ]);
  // Spechurt has one price per product: every variant gets it (45.9 + 30% = 59.67)
  assert.deepEqual(of('30100').map((w) => w.product.prices), [{ 1: 59.67, 2: 45.9 }, { 1: 59.67, 2: 45.9 }]);
  assert.deepEqual(of('30200').map((w) => [w.product.sku, (w.product.text_fields as Record<string, unknown>).name]), [['SPECHURT-30200-77', 'Buty taktyczne — 43']]);
  assert.deepEqual(of('30300').map((w) => w.product.sku), ['SPECHURT-30300'], 'a product without variants keeps its SKU');
});

test('sharg size without a purchase price → price 0 + price_review for that size only (HA-3.01 per size, no fallback)', () => {
  const p = sharg.find((x) => x.connector_product_id === '200100')!;
  const noPrice = { ...p, variants: p.variants.map((v, i) => (i === 1 ? { ...v, price_purchase: null } : v)) };
  const writes = importRun(expandSizeRecords([noPrice], 'sharg'), 'sharg');
  assert.deepEqual(writes.map((w) => (w.product.prices as Record<string, number>)[1]), [130, 0, 156]);
  assert.deepEqual(writes.map((w) => (w.product.tags as string[]).includes('price_review')), [false, true, false]);
});

// ── SKU ──────────────────────────────────────────────────────────────────────

test('size SKU: <SUPPLIER>-<product id>-<size id>; Spechurt ids with the product prefix are not doubled (D1 B)', () => {
  assert.equal(sizeSkuPart('sharg', '200100', '3'), '200100-3');
  assert.equal(sizeSkuPart('spechurt', '16433', '16433-27'), '16433-27');
  assert.equal(sizeSkuPart('spechurt', '16433', '77'), '16433-77', 'no prefix → product id + variant id (D1 A form)');
  assert.equal(sizeSkuPart('spechurt', '16433', '164330-1'), '16433-164330-1', 'a longer id that only starts with the digits is not a prefix');
  assert.equal(sizeSkuPart('spechurt', '16433', '16433-'), '16433-16433-', 'nothing after the prefix → no stripping');
  assert.equal(sizeSkuPart('sharg', '200100', '200100-3'), '200100-200100-3', 'Sharg: always the literal form');
});

test('size SKUs are unique across both feeds and never equal a <SUPPLIER>-<sku> of a product without sizes', () => {
  const all: string[] = [];
  for (const [s, products] of [['sharg', sharg], ['spechurt', spechurt]] as const) {
    const expanded = expandSizeRecords(products, s);
    assert.deepEqual(sizeSkuCollisions(expanded, s), { duplicates: [], withPlain: [] });
    all.push(...expanded.map((p) => blSku(s, p.connector_sku)));
  }
  assert.equal(new Set(all).size, all.length);
  // Feed SKUs of products without sizes are digits only (Sharg code_external, Spechurt id); a size SKU
  // always has a '-' after the product id, so the two shapes cannot meet
  for (const p of [...sharg, ...spechurt].filter((x) => !x.has_variants)) assert.match(p.connector_sku, /^\d+$/);
});

test('sizeSkuCollisions reports a duplicate size SKU and a clash with a product without sizes', () => {
  const base = spechurt.find((p) => p.connector_product_id === '30100')!;
  const twin = { ...base, variants: [base.variants[0], { ...base.variants[0], ean: null }] };
  const clash = { ...spechurt.find((p) => p.connector_product_id === '30300')!, connector_sku: '30100-28' };
  const res = sizeSkuCollisions(expandSizeRecords([twin, base, clash], 'spechurt'), 'spechurt');
  assert.deepEqual(res.duplicates, ['SPECHURT-30100-27']);
  assert.deepEqual(res.withPlain, ['SPECHURT-30100-28']);
});

// ── Tags (BL stub) ───────────────────────────────────────────────────────────

/** The flattened record of Sharg 200100 (SKU of size S's code_external, EAN of size S) + a Kolba record with size M's EAN. */
const stubCatalogue = () => new Map<number, ExistingRecord>([
  [900, { tags: ['approved', 'permit_off', 'review', 'wyprzedaz'], sku: 'SHARG-501', ean: '5905247600011', weight: 0.9, features: { 'SKU Sharg': '501' }, prices: { 1: 260 }, textFields: { name: 'Kurtka polowa' } }],
  [950, { tags: ['zestaw'], sku: 'KOLBA-777', ean: '5905247600028', weight: 0.95, features: { 'SKU Kolba': '777' }, prices: { 1: 150 } }],
]);

test('RED PROOF tags: new size records inherit approved + permit_off (+ other admin tags) of the flattened record; import tags recomputed', () => {
  const writes = importRun(expandSizeRecords(sharg, 'sharg'), 'sharg', stubCatalogue());
  const bySku = new Map(writes.map((w) => [w.product.sku as string, w]));
  const created = bySku.get('SHARG-200100-5')!;
  assert.equal(created.id, undefined, 'size L has no record yet → created');
  // without inheritance a new record gets only the import tags ['auto', 'age_18'] and is not published
  assert.deepEqual(created.product.tags, ['approved', 'permit_off', 'wyprzedaz', 'auto', 'age_18']);
  assert.equal((created.product.tags as string[]).includes('review'), false, 'review is import-owned: recomputed, not copied');
});

test('tags: the size that matches the flattened record takes it over (SKU → size SKU), its tags stay its own', () => {
  const writes = importRun(expandSizeRecords(sharg, 'sharg'), 'sharg', stubCatalogue());
  const s = writes.find((w) => w.id === 900)!;
  assert.equal(s.product.sku, 'SHARG-200100-3');
  assert.deepEqual(s.product.tags, ['approved', 'permit_off', 'wyprzedaz', 'auto', 'age_18']);
});

test('tags (D3 A): a size matched by EAN to another supplier\'s record never adds approved or any admin tag to it', () => {
  const writes = importRun(expandSizeRecords(sharg, 'sharg'), 'sharg', stubCatalogue());
  const k = writes.find((w) => w.id === 950)!;
  assert.equal(k.product.sku, 'KOLBA-777', 'shared record keeps the creating supplier\'s SKU (D1 of HA-2.28)');
  assert.deepEqual(k.product.tags, ['zestaw', 'auto', 'age_18']);
});

// ── „Grupa wariantów” / „Wariant” ────────────────────────────────────────────

const size = expandSizeRecords(sharg, 'sharg').find((p) => p.connector_sku === '200100-4')!;
const tf = (existing?: unknown) => importUpsert(size, 'sharg', env, resolved, existing === undefined ? undefined : { tags: [], sku: 'SHARG-200100-4', ean: '', weight: 0, features: {}, prices: {}, textFields: existing }, { keys: KEYS }).product.text_fields as Record<string, unknown>;

test('fields: a new size record gets Group = <supplier>-<product id> and Variant = size label', () => {
  assert.equal(tf().extra_field_201, 'sharg-200100');
  assert.equal(tf().extra_field_202, 'M');
});

test('RED PROOF fields: a value typed in the panel is never overwritten by the import; an empty field is filled', () => {
  const t = tf({ name: 'x', extra_field_201: 'kurtki-polowe', extra_field_202: '' });
  assert.equal('extra_field_201' in t, false, 'manual group → key not sent (BL keeps it)');
  assert.equal(t.extra_field_202, 'M', 'empty label → filled');
  const lang = tf({ 'extra_field_202|pl': 'rozm. M' });
  assert.equal('extra_field_202' in lang, false, 'a single language variant counts as filled (as „Marża %”)');
  assert.equal(lang.extra_field_201, 'sharg-200100');
  assert.deepEqual(sizeTextFields(size, KEYS, { extra_field_201: '  ', extra_field_202: null }), { extra_field_201: 'sharg-200100', extra_field_202: 'M' });
});

test('fields: the sync never writes text fields — stock and prices only', () => {
  const index = emptyMatchIndex();
  addToMatchIndex(index, 900, '5905247600011', 'SHARG-200100-3');
  const plan = planSync(expandSizeRecords(sharg, 'sharg'), 'sharg', index, env, { kind: 'off' }, new MarginTally(() => {}), new Map([[900, ['sharg' as Supplier]]]));
  assert.deepEqual(Object.keys(plan), ['stockUpdates', 'priceUpdates', 'matched', 'unmatched', 'priceReview', 'priceSkipped', 'priceSkippedNotMember', 'priceLeftToPricing']);
  assert.deepEqual(plan.stockUpdates, { 900: { bl_9: 2 } });
  assert.deepEqual(plan.priceUpdates, { 900: { 1: 130, 2: 100 } });
});

// ── Sync and assortment filter per size ──────────────────────────────────────

test('RED PROOF sync: stock and price per size with the import key — not the sum of sizes', () => {
  const index = emptyMatchIndex();
  addToMatchIndex(index, 900, '5905247600011', 'SHARG-200100-3');
  addToMatchIndex(index, 901, '5905247600028', 'SHARG-200100-4');
  const members = new Map<number, Supplier[]>([[900, ['sharg']], [901, ['sharg']]]);
  const plan = planSync(expandSizeRecords(sharg, 'sharg'), 'sharg', index, env, { kind: 'off' }, new MarginTally(() => {}), members);
  // before: the flattened product matched 900 through size S's EAN and wrote stock 8 there
  assert.deepEqual(plan.stockUpdates, { 900: { bl_9: 2 }, 901: { bl_9: 6 } });
  assert.deepEqual(plan.priceUpdates, { 900: { 1: 130, 2: 100 }, 901: { 1: 143, 2: 110 } });
  assert.equal(plan.unmatched, 2, 'size L and the knife are not in BL yet');
});

test('assortment filter decides per size (its own stock): size L with stock 0 is dropped, S and M admitted', () => {
  const rules = { ...ASSORTMENT_RULES, allowedHydraNums: ['13.1'], enabledSuppliers: ['sharg'], minPricePln: 0 };
  const sizes = expandSizeRecords(sharg, 'sharg').filter((p) => p.size);
  assert.deepEqual(sizes.map((p) => filterProduct(p, '13.1', p.stock, 0, 0, rules).reason), ['ok', 'ok', 'no_stock']);
  const whole = sharg.find((p) => p.connector_product_id === '200100')!;
  assert.equal(filterProduct(whole, '13.1', whole.stock, 0, 0, rules).reason, 'ok', 'before: one record admitted on the summed stock');
});

// ── Off = main ───────────────────────────────────────────────────────────────

const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(canon(v))).digest('hex');
const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/main-import-payloads.json'), 'utf8')) as Record<string, string>;

function samples(): Array<[Supplier, string, NormalizedProduct[]]> {
  const R = path.join(__dirname, '..', 'samples');
  const repaired = (file: string, item: string, close: string) => {
    const x = fs.readFileSync(path.join(R, file), 'utf8');
    return x.includes(close) ? x : x.slice(0, x.lastIndexOf(item) + item.length) + close;
  };
  return [
    ['kolba', 'kolba', connectors.kolba.parse(repaired('kolba_sample.xml', '</produkt>', '</produkty>'))],
    ['sharg', 'sharg', connectors.sharg.parse(repaired('sharg_full_sample.xml', '</product>', '</products></offer>'))],
    ['spechurt', 'spechurt', connectors.spechurt.parse(repaired('spechurt_sample.xml', '</produkt>', '</produkty>'))],
    ['sharg', 'sharg-multi', sharg],
    ['spechurt', 'spechurt-multi', spechurt],
  ];
}

const ENVS: Record<string, WriteEnv> = {
  plain: env,
  groups: { ...env, purchaseGroups: { kolba: 11, sharg: 12, spechurt: 13 } },
};
const existings = (s: string): Record<string, ExistingRecord | undefined> => ({
  none: undefined,
  own: { tags: ['approved', 'permit_off', 'review', 'price_review'], sku: `${s.toUpperCase()}-1`, ean: '', weight: 0.5, features: { Kolor: 'czarny' }, prices: { 1: 10, 12: 4 }, marginRaw: '45' },
  foreign: { tags: ['approved', 'x'], sku: 'KOLBA-999', ean: '5905247629906', weight: 0, features: { 'SKU Kolba': '999' }, prices: { 1: 10, 11: 3 }, marginRaw: undefined },
});

function compare(keys: SizeFieldKeys | null, only: (p: NormalizedProduct, s: Supplier) => boolean) {
  let n = 0;
  const diff: string[] = [];
  for (const [s, label, products] of samples()) {
    for (const p of products) {
      if (!only(p, s)) continue;
      for (const [en, e] of Object.entries(ENVS)) {
        for (const [xn, existing] of Object.entries(existings(s))) {
          const key = `${label}|${p.connector_product_id}|${en}|${xn}`;
          const { product, price, priceReview, shared } = importUpsert(p, s, e, resolved, existing, { keys, inheritTags: ['approved'] });
          n++;
          if (golden[key] !== sha({ product, price, priceReview, shared })) diff.push(key);
        }
      }
    }
  }
  return { n, diff };
}

test('both field IDs unset: every import payload identical to main (all samples + fragments, 216 cases)', () => {
  // the feed is not split when off, so products with sizes are compared too
  const { n, diff } = compare(null, () => true);
  assert.equal(n, Object.keys(golden).length - 1);
  assert.deepEqual(diff, []);
});

test('field IDs set: a product without sizes still gives exactly the payload of main', () => {
  const { n, diff } = compare(KEYS, (p, s) => expandSizeRecords([p], s)[0] === p);
  assert.ok(n >= 150, `compared ${n}`);
  assert.deepEqual(diff, []);
});

test('expandSizeRecords: products without sizes and all of Kolba are passed through as the same objects', () => {
  for (const [s, , products] of samples()) {
    for (const p of expandSizeRecords(products, s)) if (!p.size) assert.ok(products.includes(p));
  }
  assert.equal(expandSizeRecords(samples()[0][2], 'kolba').every((p) => !p.size), true);
});

// ── Settings ─────────────────────────────────────────────────────────────────

test('loadSizeFieldConfig: both or none; one, a malformed or a shared ID stops the run', () => {
  assert.deepEqual(loadSizeFieldConfig({}), { kind: 'off' });
  assert.deepEqual(loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: ' ', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: '' }), { kind: 'off' });
  assert.deepEqual(loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: 'extra_field_202' }), { kind: 'on', keys: KEYS });
  assert.equal(loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201' }).kind, 'invalid');
  assert.equal(loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: 'Wariant' }).kind, 'invalid');
  assert.equal(loadSizeFieldConfig({ BASELINKER_EXTRA_FIELD_VARIANT_GROUP: '201', BASELINKER_EXTRA_FIELD_VARIANT_LABEL: '201' }).kind, 'invalid');
});

// ── Dry-run: migration plan ──────────────────────────────────────────────────

test('migration plan: taken over by the size whose key matches; no match + own SKU → withdraw; foreign → left alone', () => {
  const index = emptyMatchIndex();
  addToMatchIndex(index, 900, '5905247600011', 'SHARG-501');         // Sharg 200100: EAN of size S
  const sIndex = emptyMatchIndex();
  addToMatchIndex(sIndex, 700, '', 'SPECHURT-30100');                // Spechurt 30100: matched by SKU only
  addToMatchIndex(sIndex, 701, '5905247600073', 'KOLBA-12');         // Spechurt 30200: a Kolba record (EAN)
  addToMatchIndex(sIndex, 702, '5905247600073', 'x');                // (never reached — the first EAN wins)
  const shargRows = planSizeMigration(sharg, dropAmbiguousEans(expandSizeRecords(sharg, 'sharg')).products, 'sharg', index);
  assert.deepEqual(shargRows.map((r) => [r.group, r.oldId, r.migration, r.takenBy]), [['sharg-200100', 900, 'taken_over', 'SHARG-200100-3']]);
  // a sIndex without the Kolba record's size: rebuild so that 30200's only variant has another EAN
  const spe = spechurt.map((p) => (p.connector_product_id === '30200' ? { ...p, variants: [{ ...p.variants[0], ean: '5905247600097' }] } : p));
  const rows = planSizeMigration(spe, dropAmbiguousEans(expandSizeRecords(spe, 'spechurt')).products, 'spechurt', sIndex);
  assert.deepEqual(rows.map((r) => [r.group, r.oldId, r.migration]), [['spechurt-30100', 700, 'withdraw'], ['spechurt-30200', 701, 'left_alone']]);
  assert.deepEqual(sizePlanSummary(rows), { products: 2, sizes: 3, newRecords: 3, takenOver: 0, withdraw: 1, leftAlone: 1 });
  assert.equal(withdrawalLines(rows).length, 2);
  assert.match(withdrawalLines(rows)[0], /^ {2}700 +SPECHURT-30100 +wycofanie/);
});

test('dry-run table: ≥ 10 products when there are 10, withdrawals first, no URL or key in any line', () => {
  const many: NormalizedProduct[] = [];
  const base = sharg.find((p) => p.connector_product_id === '200100')!;
  for (let i = 0; i < 12; i++) many.push({ ...base, connector_product_id: String(300000 + i), source_url: 'https://hurt.example/edi?token=abc123', name: `Kurtka ${i}` });
  const rows = planSizeMigration(many, expandSizeRecords(many, 'sharg'), 'sharg', null);
  const lines = sizePlanTable(rows, (purchase) => (purchase === null ? null : purchase * 1.3), 10);
  assert.equal(lines.filter((l) => l.startsWith('  sharg-')).length, 10);
  assert.equal(lines.filter((l) => /^ {4}SHARG-/.test(l)).length, 30);
  assert.equal(lines.some((l) => /key=|token=|https?:/.test(l)), false);
  assert.match(lines.at(-1)!, /2 more products with sizes/);
});

test('dry-run section: counts, filter effect, the WHOLE withdrawal list (beyond the table), time estimate, no URL', () => {
  const many: NormalizedProduct[] = [];
  const base = spechurt.find((p) => p.connector_product_id === '30100')!;
  const index = emptyMatchIndex();
  for (let i = 0; i < 20; i++) {
    const pid = String(40000 + i);
    many.push({ ...base, connector_product_id: pid, connector_sku: pid, ean: null, source_url: 'https://feed.example/key/s3cr3t',
      variants: base.variants.map((v, k) => ({ ...v, variant_id: `${pid}-${k}`, ean: null, stock: k })) });
    addToMatchIndex(index, 800 + i, '', `SPECHURT-${pid}`); // flattened, matched by SKU only → nobody takes it over
  }
  const split = dropAmbiguousEans(expandSizeRecords(many, 'spechurt')).products;
  const lines = sizeSectionLines('spechurt', false, many, index, (p) => (p.stock ?? 0) > 0, (x) => (x === null ? null : x * 1.3), split);
  const text = lines.join('\n');
  assert.match(text, /off — preview only; nothing changes until BASELINKER_EXTRA_FIELD_VARIANT_GROUP and BASELINKER_EXTRA_FIELD_VARIANT_LABEL are set/);
  assert.match(text, /products with sizes: 20 → size records: 40/);
  assert.match(text, /size SKU collisions: 0 duplicated among sizes, 0 equal to a product without sizes/);
  assert.match(text, /today 20 of 20 products with sizes admitted .* per size 20 of 40 size records admitted/);
  assert.match(text, /taken over 0, TO WITHDRAW 20 /);
  assert.equal(lines.filter((l) => /^ {2}8\d\d +SPECHURT-4\d+ +wycofanie/.test(l)).length, 20, 'every record to withdraw is listed, not only the 15 of the table');
  assert.match(text, /import estimate: today 20 upserts ≈ 1 min; with sizes 20 upserts ≈ 1 min/);
  assert.equal(/key\/|key=|token=|https?:/.test(text), false);
});

test('audit E: a record with sizes counts as flattened until it carries „Grupa wariantów”; groups counted by the field', () => {
  assert.equal(isFlattenedRecord({ parentId: 0, variants: 0, variantGroup: '' }), true);
  assert.equal(isFlattenedRecord({ parentId: 0, variants: 0, variantGroup: 'sharg-200100' }), false, 'after migration → not flattened');
  assert.equal(isFlattenedRecord({ parentId: 0, variants: 2, variantGroup: '' }), false, 'BL variants are not flattening');
  const c = countSizeGroups([
    { variantGroup: 'sharg-200100', variantLabel: 'S' }, { variantGroup: 'sharg-200100', variantLabel: 'M' },
    { variantGroup: 'spechurt-30100', variantLabel: '' }, { variantGroup: ' ', variantLabel: 'x' }, { variantGroup: '', variantLabel: '' },
  ]);
  assert.deepEqual({ groups: c.groups, records: c.records, withoutLabel: c.withoutLabel }, { groups: 2, records: 3, withoutLabel: 1 });
  assert.equal(c.byGroup.get('sharg-200100'), 2);
});

test('category: a size record is resolved as its feed product (name without the size label)', () => {
  const sizes = expandSizeRecords(sharg, 'sharg').filter((p) => p.size);
  assert.deepEqual(sizes.map((p) => forCategory(p).name), ['Kurtka polowa', 'Kurtka polowa', 'Kurtka polowa']);
  const plain = sharg.find((p) => p.connector_product_id === '200200')!;
  assert.equal(forCategory(plain), plain);
});
