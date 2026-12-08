/**
 * Sizes as separate BaseLinker records (HA-3.02, model tj 2026-10-26).
 *
 * A Sharg or Spechurt product with sizes used to be ONE record (stock = sum, EAN = first size). With
 * both extra-field IDs set (BASELINKER_EXTRA_FIELD_VARIANT_GROUP / _LABEL) every size becomes its own
 * NormalizedProduct — and so its own upsert, sync row and assortment-filter decision:
 *
 *   SKU      `<SUPPLIER>-<product id>-<size id>` — size id = the feed's stable id (Sharg size/@id,
 *            Spechurt wariant_id), never the label. Spechurt ids already start with the product id
 *            (`30100-27`) → `SPECHURT-30100-27`, otherwise `SPECHURT-<product id>-<id>` (D1 B)
 *   EAN      the size's (normalised on write, HA-2.38); stock and purchase price the size's — no
 *            fallback to another size (HA-3.01 price guard per size); Spechurt: the product's price
 *   name     `<product name> — <size label>` (D4 A)
 *   fields   „Grupa wariantów” = `<supplier>-<product id>`, „Wariant” = label — written only when the
 *            record's field is empty: a value typed in the panel wins (like `permit_off`)
 *   tags     a NEW size record inherits the admin tags of the old flattened record; an existing
 *            record keeps its own — a size matched by EAN to another supplier's record never adds
 *            `approved` or any admin tag to it (D3 A). Import tags are computed as for any product.
 *
 * A Spechurt product with exactly one variant is a size record too (D5 A). Kolba is out of scope (its
 * feed gives only a variant count). Both IDs unset → nothing here runs: payloads as before HA-3.02.
 *
 * Migration of the old flattened record (D2 B): the size whose import key matches it takes it over
 * (its SKU changes to the size SKU); a record no size matches is withdrawn by the existing sync rule
 * (stock 0 in the supplier's warehouse, HA-2.38 valves, nothing deleted). planSizeMigration shows
 * both lists in the dry-run, before the IDs are set.
 *
 * Pure functions: no I/O, no BaseLinker calls.
 */

import type { NormalizedProduct } from './types';
import { blSku, findBLMatch, isOwnSku, type BLMatchIndex, type Supplier } from './bl-match-key';
import { IMPORT_OWNED_TAGS } from './import-tags';
import { readMarginRaw } from './margin';
import { redactSecrets } from './import-audit';

export const VARIANT_GROUP_ENV = 'BASELINKER_EXTRA_FIELD_VARIANT_GROUP';
export const VARIANT_LABEL_ENV = 'BASELINKER_EXTRA_FIELD_VARIANT_LABEL';

/** `text_fields` keys of the two fields, e.g. `extra_field_201`. */
export interface SizeFieldKeys {
  group: string;
  label: string;
}

export type SizeFieldConfig =
  | { kind: 'off' }
  | { kind: 'on'; keys: SizeFieldKeys }
  | { kind: 'invalid'; message: string };

const fieldKey = (v: string): string | null => {
  const m = /^(?:extra_field_)?(\d+)$/.exec(v);
  return m ? `extra_field_${m[1]}` : null;
};

/** Both IDs or none; one set, a malformed or a shared ID → invalid (the run stops, nothing guessed). */
export function loadSizeFieldConfig(env: Readonly<Record<string, string | undefined>>): SizeFieldConfig {
  const g = (env[VARIANT_GROUP_ENV] ?? '').trim();
  const l = (env[VARIANT_LABEL_ENV] ?? '').trim();
  if (!g && !l) return { kind: 'off' };
  if (!g || !l) return { kind: 'invalid', message: `${VARIANT_GROUP_ENV} and ${VARIANT_LABEL_ENV} must be set together (now only ${g ? VARIANT_GROUP_ENV : VARIANT_LABEL_ENV})` };
  const group = fieldKey(g);
  const label = fieldKey(l);
  if (!group) return { kind: 'invalid', message: `${VARIANT_GROUP_ENV}="${g}" is not a BL extra field ID (expected a number, e.g. 201)` };
  if (!label) return { kind: 'invalid', message: `${VARIANT_LABEL_ENV}="${l}" is not a BL extra field ID (expected a number, e.g. 202)` };
  if (group === label) return { kind: 'invalid', message: `${VARIANT_GROUP_ENV} and ${VARIANT_LABEL_ENV} point at the same field (${group})` };
  return { kind: 'on', keys: { group, label } };
}

// ── Splitting ─────────────────────────────────────────────────────────────────

export const SIZE_SUPPLIERS: readonly Supplier[] = ['sharg', 'spechurt'];

/** The bare part of the size SKU (after `<SUPPLIER>-`), from the stable ids of the feed. */
export function sizeSkuPart(supplier: Supplier, productId: string, sizeId: string): string {
  const pid = productId.trim();
  const sid = sizeId.trim();
  if (supplier === 'spechurt' && sid.startsWith(`${pid}-`) && sid.length > pid.length + 1) return sid;
  return `${pid}-${sid}`;
}

export const sizeGroup = (supplier: Supplier, productId: string) => `${supplier}-${productId.trim()}`;

export const sizeName = (name: string, label: string) => `${name} — ${label}`;

/** True when the product is split by expandSizeRecords. */
export function hasSizes(p: NormalizedProduct, supplier: Supplier): boolean {
  return SIZE_SUPPLIERS.includes(supplier) && p.has_variants && p.variants.length > 0
    && p.variants.every((v) => String(v.variant_id ?? '').trim() !== '');
}

/** One feed product with sizes → one product per size; any other product unchanged (same object). */
export function splitSizes(p: NormalizedProduct, supplier: Supplier): NormalizedProduct[] {
  if (!hasSizes(p, supplier)) return [p];
  const parentSku = (p.connector_sku ?? '').trim();
  return p.variants.map((v) => {
    const label = (v.label ?? v.variant_name ?? '').trim() || String(v.variant_id);
    const sizeId = String(v.variant_id).trim();
    return {
      ...p,
      connector_sku: sizeSkuPart(supplier, p.connector_product_id, sizeId),
      ean: v.ean,
      name: sizeName(p.name, label),
      price_gross: v.price_gross,
      price_net: v.price_net,
      price_purchase: v.price_purchase ?? null,
      price_compare: v.price_compare !== undefined ? v.price_compare : p.price_compare,
      stock: v.stock,
      weight_g: v.weight_g ?? p.weight_g,
      has_variants: false,
      variants: [],
      size: { group: sizeGroup(supplier, p.connector_product_id), label, size_id: sizeId, parent_sku: parentSku, parent_ean: p.ean, parent_name: p.name },
    };
  });
}

/**
 * What category resolution sees: a size record as its feed product (name without the size label), so
 * category and tags are the product's — a rule matching a word of the name cannot hit the label.
 */
export function forCategory(p: NormalizedProduct): NormalizedProduct {
  return p.size ? { ...p, name: p.size.parent_name } : p;
}

export function expandSizeRecords(products: readonly NormalizedProduct[], supplier: Supplier): NormalizedProduct[] {
  return products.flatMap((p) => splitSizes(p, supplier));
}

// ── Upsert extras ─────────────────────────────────────────────────────────────

const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

/**
 * „Grupa wariantów” / „Wariant” to add to `text_fields`: only for a size record, only fields that are
 * empty on the record (`existingTextFields` from getInventoryProductsData; undefined = new record).
 */
export function sizeTextFields(p: NormalizedProduct, keys: SizeFieldKeys | null, existingTextFields?: unknown): Record<string, string> {
  if (!keys || !p.size) return {};
  const out: Record<string, string> = {};
  if (isEmpty(readMarginRaw(existingTextFields, keys.group))) out[keys.group] = p.size.group;
  if (isEmpty(readMarginRaw(existingTextFields, keys.label))) out[keys.label] = p.size.label;
  return out;
}

/**
 * Tags the import merges its own into: an existing record's own tags; a new size record — the admin
 * tags of the old flattened record (`inheritFrom`); anything else — none.
 */
export function upsertBaseTags(existingTags: readonly string[] | undefined, inheritFrom?: readonly string[]): string[] {
  if (existingTags) return [...existingTags];
  return (inheritFrom ?? []).filter((t) => !IMPORT_OWNED_TAGS.has(t));
}

/** The old flattened record of a size record: what its feed product matched before the split. */
export function flattenedRecordId(index: BLMatchIndex, supplier: Supplier, p: NormalizedProduct): number | undefined {
  if (!p.size) return undefined;
  return findBLMatch(index, supplier, p.size.parent_ean, p.size.parent_sku)?.id;
}

// ── Dry-run: SKU collisions, migration plan, table ────────────────────────────

/**
 * Size SKUs that are not unique: twice among the sizes of this feed, or equal to the SKU of a product
 * without sizes of the same feed. Both would join two goods in one record.
 */
export function sizeSkuCollisions(expanded: readonly NormalizedProduct[], supplier: Supplier): { duplicates: string[]; withPlain: string[] } {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const plain = new Set(expanded.filter((p) => !p.size).map((p) => blSku(supplier, p.connector_sku)).filter(Boolean));
  const withPlain = new Set<string>();
  for (const p of expanded) {
    if (!p.size) continue;
    const sku = blSku(supplier, p.connector_sku);
    if (seen.has(sku)) duplicates.add(sku);
    seen.add(sku);
    if (plain.has(sku)) withPlain.add(sku);
  }
  return { duplicates: [...duplicates].sort(), withPlain: [...withPlain].sort() };
}

export type MigrationKind = 'none' | 'taken_over' | 'withdraw' | 'left_alone';

export interface SizeRow {
  sku: string;
  ean: string;
  stock: number;
  purchase: number | null;
  /** the BL record the size matches today, if any */
  matchId?: number;
}

export interface SizePlanRow {
  supplier: Supplier;
  productId: string;
  name: string;
  group: string;
  sizes: Array<SizeRow & { label: string }>;
  /** the old flattened record (the feed product's match before the split) */
  oldId?: number;
  oldSku?: string;
  migration: MigrationKind;
  /** taken_over: the size SKU that updates the old record */
  takenBy?: string;
}

/**
 * Per feed product with sizes: its size records and what happens to the old flattened record —
 * `taken_over` (a size of today's feed matches it — EAN or SKU key, as the import), `withdraw` (no item
 * of today's feed matches it and it carries this supplier's SKU: the sync sets its stock to 0 here),
 * `left_alone` (no match, but another supplier's record without this supplier's SKU: the HA-2.38 sync
 * rule never zeroes it — listed for a manual look), `none` (no old record).
 * `products` is the feed as parsed (not expanded); `expanded` the same after expandSizeRecords and
 * dropAmbiguousEans, i.e. exactly what the import and sync match.
 */
export function planSizeMigration(
  products: readonly NormalizedProduct[],
  expanded: readonly NormalizedProduct[],
  supplier: Supplier,
  index: BLMatchIndex | null,
): SizePlanRow[] {
  const matchOf = (p: NormalizedProduct) => (index ? findBLMatch(index, supplier, p.ean, p.connector_sku)?.id : undefined);
  /** BL record → SKU of the first item of today's feed that matches it (sizes first) */
  const takerOf = new Map<number, string>();
  for (const p of [...expanded.filter((x) => x.size), ...expanded.filter((x) => !x.size)]) {
    const id = matchOf(p);
    if (id !== undefined && !takerOf.has(id)) takerOf.set(id, blSku(supplier, p.connector_sku));
  }
  const sizesOf = new Map<string, NormalizedProduct[]>();
  for (const p of expanded) if (p.size) sizesOf.set(p.size.group, [...(sizesOf.get(p.size.group) ?? []), p]);

  const rows: SizePlanRow[] = [];
  for (const p of products) {
    if (!hasSizes(p, supplier)) continue;
    const group = sizeGroup(supplier, p.connector_product_id);
    const sizes = (sizesOf.get(group) ?? []).map((s) => ({
      sku: blSku(supplier, s.connector_sku), ean: s.ean ?? '', stock: s.stock ?? 0, purchase: s.price_purchase, label: s.size!.label, matchId: matchOf(s),
    }));
    const oldId = index ? findBLMatch(index, supplier, p.ean, p.connector_sku)?.id : undefined;
    const row: SizePlanRow = { supplier, productId: p.connector_product_id, name: p.name, group, sizes, migration: 'none' };
    if (oldId !== undefined) {
      row.oldId = oldId;
      row.oldSku = index!.skuById.get(oldId) ?? '';
      // a size of its own group first; otherwise any item of today's feed keeps it matched
      const taker = sizes.find((s) => s.matchId === oldId)?.sku ?? takerOf.get(oldId);
      if (taker) { row.migration = 'taken_over'; row.takenBy = taker; }
      else row.migration = isOwnSku(supplier, row.oldSku) ? 'withdraw' : 'left_alone';
    }
    rows.push(row);
  }
  return rows;
}

export interface SizePlanSummary {
  products: number;
  sizes: number;
  /** size records without a BL record today — created by the next import (if the filter admits them) */
  newRecords: number;
  takenOver: number;
  withdraw: number;
  leftAlone: number;
}

export function sizePlanSummary(rows: readonly SizePlanRow[]): SizePlanSummary {
  return {
    products: rows.length,
    sizes: rows.reduce((a, r) => a + r.sizes.length, 0),
    newRecords: rows.reduce((a, r) => a + r.sizes.filter((s) => s.matchId === undefined).length, 0),
    takenOver: rows.filter((r) => r.migration === 'taken_over').length,
    withdraw: rows.filter((r) => r.migration === 'withdraw').length,
    leftAlone: rows.filter((r) => r.migration === 'left_alone').length,
  };
}

const MIGRATION_LABEL: Record<MigrationKind, string> = {
  none: 'brak starego rekordu',
  taken_over: 'przejęty',
  withdraw: 'DO WYCOFANIA (sync: stan 0)',
  left_alone: 'bez dopasowania, rekord innej hurtowni (sync zeruje go tylko z parametrem SKU tej hurtowni)',
};

const money = (n: number | null) => (n === null ? '—' : n.toFixed(2));

/**
 * The dry-run table: withdrawals first, then take-overs, then the rest; at most `max` products (≥ 10
 * whenever there are 10). SKU, EAN, numbers and labels only — no URLs; every line through redactSecrets.
 * `price` = the selling price the import would write for a size (null = price_review).
 */
export function sizePlanTable(rows: readonly SizePlanRow[], price: (purchase: number | null) => number | null, max = 15): string[] {
  if (rows.length === 0) return [];
  const rank: Record<MigrationKind, number> = { withdraw: 0, left_alone: 1, taken_over: 2, none: 3 };
  const shown = [...rows].sort((a, b) => rank[a.migration] - rank[b.migration] || a.productId.localeCompare(b.productId)).slice(0, Math.max(max, 10));
  const out: string[] = [];
  for (const r of shown) {
    const old = r.oldId !== undefined ? `stary rekord BL ${r.oldId} (${r.oldSku || 'bez SKU'}): ${MIGRATION_LABEL[r.migration]}${r.takenBy ? ` → ${r.takenBy}` : ''}` : MIGRATION_LABEL.none;
    out.push(`  ${r.group}  ${r.name.slice(0, 50)} — ${old}`);
    out.push(`    ${'SKU'.padEnd(26)} ${'EAN'.padEnd(14)} ${'stan'.padStart(5)} ${'zakup'.padStart(9)} ${'cena'.padStart(9)} ${'Grupa'.padEnd(18)} ${'Wariant'.padEnd(12)} BL`);
    for (const s of r.sizes) {
      const p = price(s.purchase);
      out.push(`    ${s.sku.slice(0, 26).padEnd(26)} ${s.ean.slice(0, 14).padEnd(14)} ${String(s.stock).padStart(5)} ${money(s.purchase).padStart(9)} ${(p === null ? 'review' : p.toFixed(2)).padStart(9)} ${r.group.slice(0, 18).padEnd(18)} ${s.label.slice(0, 12).padEnd(12)} ${s.matchId !== undefined ? s.matchId : 'nowy'}`);
    }
  }
  if (rows.length > shown.length) out.push(`  … ${rows.length - shown.length} more products with sizes`);
  return out.map(redactSecrets);
}

/** Every old record to withdraw or look at — the whole list, always printed (D2: before the IDs are set). */
export function withdrawalLines(rows: readonly SizePlanRow[]): string[] {
  return rows
    .filter((r) => r.migration === 'withdraw' || r.migration === 'left_alone')
    .map((r) => `  ${String(r.oldId).padEnd(10)} ${(r.oldSku ?? '').slice(0, 24).padEnd(24)} ${r.migration === 'withdraw' ? 'wycofanie' : 'bez zmian '} ${r.group.padEnd(18)} ${r.name.slice(0, 60)}`)
    .map(redactSecrets);
}

/** For the import / sync log: size records of this feed vs the products they came from. */
export function expansionLine(before: number, after: readonly NormalizedProduct[]): string {
  const sizeRecords = after.filter((p) => p.size).length;
  const groups = new Set(after.filter((p) => p.size).map((p) => p.size!.group)).size;
  return `sizes as separate records: ${groups} products with sizes → ${sizeRecords} size records (feed ${before} → ${after.length} items)`;
}

/** Tags a new size record inherits: the flattened record's, from the import's read of matched records. */
export function inheritTagsFor(
  p: NormalizedProduct,
  index: BLMatchIndex,
  supplier: Supplier,
  tagsById: (id: number) => readonly string[] | undefined,
): readonly string[] | undefined {
  const id = flattenedRecordId(index, supplier, p);
  return id === undefined ? undefined : tagsById(id);
}

/** Seconds per upserted record of a full import — measured 2026-10-15 (Sharg 1,34 s, Spechurt 1,34 s). */
export const IMPORT_S_PER_RECORD = 1.34;

/**
 * The dry-run section of one supplier: products with sizes → size records, SKU collisions, the
 * assortment filter on the summed stock vs per size, the migration plan of the old flattened records
 * (table + the WHOLE withdrawal list, D2) and the import time with the extra records. `rawFeed` = the
 * feed as parsed (not split); `admits` = the import's assortment filter; `sellingPrice` = the import's
 * price for a purchase price (null = price_review). No URLs; every table line through redactSecrets.
 */
export function sizeSectionLines(
  supplier: Supplier,
  keysSet: boolean,
  rawFeed: readonly NormalizedProduct[],
  index: BLMatchIndex | null,
  admits: (p: NormalizedProduct) => boolean,
  sellingPrice: (purchase: number | null) => number | null,
  split: readonly NormalizedProduct[],
): string[] {
  const out: string[] = [];
  const rows = planSizeMigration(rawFeed, split, supplier, index);
  const sum = sizePlanSummary(rows);
  const coll = sizeSkuCollisions(split, supplier);
  const both = [...coll.duplicates, ...coll.withPlain];
  out.push(`\n  ── sizes as separate records (HA-3.02): ${keysSet ? 'ON — the import runs on size records' : `off — preview only; nothing changes until ${VARIANT_GROUP_ENV} and ${VARIANT_LABEL_ENV} are set`} ──`);
  out.push(`  products with sizes: ${sum.products} → size records: ${sum.sizes}`);
  out.push(`  size SKU collisions: ${coll.duplicates.length} duplicated among sizes, ${coll.withPlain.length} equal to a product without sizes${both.length ? ` — first: ${both.slice(0, 5).join(', ')}` : ''}`);
  const withSizes = new Set(rows.map((r) => r.productId));
  const flat = rawFeed.filter((p) => withSizes.has(p.connector_product_id));
  const sizes = split.filter((p) => p.size);
  const plainAdmitted = split.filter((p) => !p.size && admits(p)).length;
  const flatAdmitted = flat.filter(admits).length;
  const sizeAdmitted = sizes.filter(admits).length;
  out.push(`  assortment filter: today ${flatAdmitted} of ${flat.length} products with sizes admitted (one record, summed stock); per size ${sizeAdmitted} of ${sizes.length} size records admitted (own stock)`);
  if (!index) {
    out.push('  migration plan: skipped — needs BASELINKER_TOKEN (read-only BL products list)');
  } else {
    out.push(`  migration of old records: taken over ${sum.takenOver}, TO WITHDRAW ${sum.withdraw} (the sync sets stock 0 in this supplier's warehouse, nothing deleted), other supplier's record not matched ${sum.leftAlone}, no old record ${rows.filter((r) => r.migration === 'none').length}`);
    out.push(`  size records without a BL record (created by the import when admitted): ${sum.newRecords}`);
  }
  out.push(...sizePlanTable(rows, sellingPrice, 15));
  const listed = withdrawalLines(rows);
  if (listed.length) {
    out.push(`\n  old records no size takes over (${listed.length}: ${sum.withdraw} to withdraw, ${sum.leftAlone} other supplier's) — the whole list:`);
    out.push(`  ${'BL id'.padEnd(10)} ${'sku'.padEnd(24)} ${'what'.padEnd(10)} ${'group'.padEnd(18)} name`);
    out.push(...listed);
  }
  const today = plainAdmitted + flatAdmitted;
  const after = plainAdmitted + sizeAdmitted;
  const min = (n: number) => Math.ceil((n * IMPORT_S_PER_RECORD) / 60);
  out.push(`  import estimate: today ${today} upserts ≈ ${min(today)} min; with sizes ${after} upserts ≈ ${min(after)} min (${IMPORT_S_PER_RECORD} s per record, measured 2026-10-15)`);
  return out;
}

// ── Audit (HA-2.37 section E) ─────────────────────────────────────────────────

/** A BL record that still holds a whole product with sizes: no BL variants and no „Grupa wariantów”. */
export function isFlattenedRecord(r: { parentId: number; variants: number; variantGroup: string }): boolean {
  return r.parentId === 0 && r.variants === 0 && r.variantGroup.trim() === '';
}

export interface GroupCount {
  /** distinct „Grupa wariantów” values */
  groups: number;
  /** records with the field set */
  records: number;
  /** records with a group but an empty „Wariant” */
  withoutLabel: number;
  /** records per group value */
  byGroup: Map<string, number>;
}

/** Records grouped by the „Grupa wariantów” field (HA-3.02) — how section E counts products with sizes. */
export function countSizeGroups(records: Iterable<{ variantGroup: string; variantLabel: string }>): GroupCount {
  const byGroup = new Map<string, number>();
  let withoutLabel = 0;
  for (const r of records) {
    const g = r.variantGroup.trim();
    if (!g) continue;
    byGroup.set(g, (byGroup.get(g) ?? 0) + 1);
    if (!r.variantLabel.trim()) withoutLabel++;
  }
  return { groups: byGroup.size, records: [...byGroup.values()].reduce((a, b) => a + b, 0), withoutLabel, byGroup };
}
