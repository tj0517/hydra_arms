/**
 * BL → Supabase product sync — the body of `/api/shop/sync` with BaseLinker, Supabase and the
 * cache injected, so the publish gate and the error path can be tested against an in-memory
 * catalogue (src/lib/shop/__tests__/shopSync.test.ts). The route wires the real clients.
 *
 * HA-3.04 — variant groups: with both extra-field IDs set (BASELINKER_EXTRA_FIELD_VARIANT_GROUP /
 * _LABEL, same parser as the import) each row carries `variant_group` / `variant_label` from BL.
 * Both unset → both null (no grouping); one set or malformed → the sync refuses before any write.
 * Safeguard: a group whose products differ in requires_license, pickup_only, age_min or Hydra
 * section 01/02 is not grouped — all its products get variant_group = null and the log names the
 * group and the product ids. The check needs the whole catalogue, so rows are collected first and
 * written after it (same chunk size).
 */

import { extractBrand, getPrice, getWarehouseStock } from '@/lib/baselinker/client';
import type { BLCategory, BLProductDetail } from '@/lib/baselinker/types';
import { filterHydraCategories } from './categoryFilter';
import { PICKUP_ONLY_SECTIONS, computePermitFlags, indexCategories, resolveHydraSection } from './permitFlags';
import { isPublishable } from './publishGate';
import { readVariantField, type SizeFieldConfig } from '../../../xml-integration/variant-fields';
import type { ProductType } from '@/lib/supabase/types';

const CHUNK = 100;

export interface ShopSyncDeps {
  inventoryId: number;
  getCategories: (inventoryId: number) => Promise<BLCategory[]>;
  getProductsList: (inventoryId: number, page: number) => Promise<Record<string, unknown>>;
  getProductsData: (inventoryId: number, ids: string[]) => Promise<Record<string, BLProductDetail>>;
  /** upsert into shop_categories; returns the error message, or null */
  upsertCategories: (rows: ShopCategoryRow[]) => Promise<string | null>;
  /** upsert into shop_products; returns the error message, or null */
  upsertProducts: (rows: ShopProductRow[]) => Promise<string | null>;
  revalidate: () => void;
  /** HA-3.01: called once when the sync fails (the route answers 500) — the ops alert e-mail */
  onFailure?: (error: string) => Promise<void>;
  /** HA-3.04: loadSizeFieldConfig(process.env) — off, on (field keys) or invalid (sync refuses) */
  variantFields: SizeFieldConfig;
  /**
   * HA-3.04: product_type of existing shop_products rows (admin-set, never written by the sync) —
   * needed for pickup_only in the mixed-group check. Ids absent from the map count as 'standard'
   * (the column default for a new row). Returns the map, or an error message.
   */
  readProductTypes: (ids: number[]) => Promise<Map<number, ProductType> | string>;
  now?: () => Date;
}

export interface ShopCategoryRow {
  id: number;
  name: string;
  parent_id: number | null;
  inventory_id: number;
}

export interface ShopProductRow {
  id: number;
  inventory_id: number;
  sku: string | null;
  ean: string | null;
  name: string;
  description: string | null;
  features: Record<string, string> | null;
  brand: string | null;
  price: number;
  tax_rate: number;
  stock: number;
  weight: number | null;
  category_id: number | null;
  images: Record<string, string> | null;
  is_active: boolean;
  requires_license: boolean;
  age_min: number;
  delivery_allowed: boolean;
  variant_group: string | null;
  variant_label: string | null;
  synced_at: string;
}

export type ShopSyncResult = { ok: true; log: string[] } | { ok: false; error: string; log: string[] };

export async function runShopSync(deps: ShopSyncDeps): Promise<ShopSyncResult> {
  const log: string[] = [];
  const now = deps.now ?? (() => new Date());

  try {
    // HA-3.04: a half-configured variant setup stops the run before anything is written
    if (deps.variantFields.kind === 'invalid') throw new Error(`Variant fields: ${deps.variantFields.message}`);
    const variantKeys = deps.variantFields.kind === 'on' ? deps.variantFields.keys : null;

    // Sync categories — BL inventory also carries ~55 auto-generated
    // marketplace category paths unrelated to the real product tree; keep
    // only the Hydra taxonomy (see filterHydraCategories).
    const cats = filterHydraCategories(await deps.getCategories(deps.inventoryId));
    const catRows = cats.map((c) => ({
      id: c.category_id,
      name: c.name,
      parent_id: c.parent_id === 0 ? null : c.parent_id,
      inventory_id: deps.inventoryId,
    }));

    const catError = await deps.upsertCategories(catRows);
    if (catError) throw new Error(`Category sync: ${catError}`);
    log.push(`categories: ${catRows.length} upserted`);

    // Hydra section per product (root "01." / "02." → pickup only), read from
    // the synced category chain — never from hard-coded BL ids (HA-2.17)
    const catById = indexCategories(cats);
    let permitCount = 0;
    let pickupOnlyCount = 0;

    // Sync products (paginated)
    const allIds: string[] = [];
    let page = 1;
    while (true) {
      const batch = await deps.getProductsList(deps.inventoryId, page);
      const ids = Object.keys(batch);
      if (ids.length === 0) break;
      allIds.push(...ids);
      if (ids.length < 1000) break;
      page++;
    }

    const allRows: ShopProductRow[] = [];
    const sectionById = new Map<number, string | null>();
    for (let i = 0; i < allIds.length; i += CHUNK) {
      const chunkIds = allIds.slice(i, i + CHUNK);
      const details = await deps.getProductsData(deps.inventoryId, chunkIds);

      // Write raw BL stock — reservation netting happens at display time only
      // (shop_listing() in SQL subtracts paid-not-in-BL orders, HA-2.34). Writing raw stock
      // here prevents double-netting and keeps the DB as the canonical BL mirror.
      const rows = Object.entries(details).map(([idStr, p]): ShopProductRow => {
        const id = parseInt(idStr, 10);
        const { brand, features } = extractBrand(p.text_fields.features);
        const tags = p.tags ?? [];
        // Compliance flags from BL tags (permit / age_18 / permit_off) + Hydra
        // section; cartAnalysis.ts forces pickup on any of them (HA-2.17)
        const section = resolveHydraSection(p.category_id, catById);
        sectionById.set(id, section);
        const flags = computePermitFlags(tags, section);
        if (flags.requires_license) permitCount++;
        if (!flags.delivery_allowed) pickupOnlyCount++;
        const price = getPrice(p.prices);
        return {
          id,
          inventory_id: deps.inventoryId,
          sku: p.sku || null,
          ean: p.ean || null,
          name: p.text_fields.name,
          description: p.text_fields.description ?? null,
          features,
          brand,
          price,
          tax_rate: p.tax_rate,
          stock: Math.max(0, getWarehouseStock(p.stock)),
          weight: p.weight ?? null,
          category_id: p.category_id || null,
          images: p.images && Object.keys(p.images).length > 0 ? p.images : null,
          is_active: isPublishable(tags, price),
          requires_license: flags.requires_license,
          age_min: flags.age_min,
          delivery_allowed: flags.delivery_allowed,
          variant_group: variantKeys ? readVariantField(p.text_fields, variantKeys.group) : null,
          variant_label: variantKeys ? readVariantField(p.text_fields, variantKeys.label) : null,
          synced_at: now().toISOString(),
        };
      });
      allRows.push(...rows);
    }

    if (variantKeys) {
      const grouped = allRows.filter((r) => r.variant_group !== null).map((r) => r.id);
      const types = grouped.length > 0 ? await deps.readProductTypes(grouped) : new Map<number, ProductType>();
      if (typeof types === 'string') throw new Error(`Variant groups: product_type read failed: ${types}`);
      const v = ungroupMixedGroups(allRows, types, sectionById);
      log.push(`variant groups: ${v.groups} grouped (${v.products} products), ${v.mixed.length} mixed → not grouped`);
      for (const m of v.mixed) {
        const line = `variant group "${m.group}" mixed (${m.differs.join(', ')}) → not grouped; products ${m.ids.join(', ')}`;
        console.warn(`[shop/sync] warning: ${line}`);
        log.push(`warning: ${line}`);
      }
    } else {
      log.push('variant groups: off (BASELINKER_EXTRA_FIELD_VARIANT_GROUP / _LABEL not set)');
    }

    let totalSynced = 0;
    for (let i = 0; i < allRows.length; i += CHUNK) {
      const rows = allRows.slice(i, i + CHUNK);
      const prodError = await deps.upsertProducts(rows);
      if (prodError) throw new Error(`Product sync chunk ${i / CHUNK + 1}: ${prodError}`);
      totalSynced += rows.length;
    }

    log.push(`products: ${totalSynced} upserted (product_type, source_warehouse preserved)`);
    log.push(`compliance: ${permitCount} requires_license, ${pickupOnlyCount} pickup-only by section 01/02`);

    // Bust the shop page cache so the next visitor sees fresh stock/prices
    deps.revalidate();
    log.push('cache: shop-products tag revalidated');

    return { ok: true, log };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // The alert never changes the result: a failing alert is the alert sender's warning
    if (deps.onFailure) {
      try {
        await deps.onFailure(message);
      } catch {
        // deliverOpsAlert never throws; nothing else to do here
      }
    }
    return { ok: false, error: message, log };
  }
}

// ── HA-3.04: mixed-group safeguard ──────────────────────────────────────────

export interface MixedGroup {
  group: string;
  ids: number[];
  /** which of the compared properties differ inside the group */
  differs: string[];
}

/**
 * The flag part of pickup_only (product_pickup_only(), migration 022): non-standard type,
 * permit, no delivery or 18+. The section part of that rule is the separate „section 01/02”
 * check in ungroupMixedGroups(); the column itself is written by the database, not the sync.
 */
export function rowPickupOnly(r: Pick<ShopProductRow, 'requires_license' | 'delivery_allowed' | 'age_min'>, type: ProductType): boolean {
  return type !== 'standard' || r.requires_license || !r.delivery_allowed || r.age_min >= 18;
}

/**
 * Sets variant_group = null (in place) on every product of a group whose products differ in
 * requires_license, pickup_only, age_min or Hydra section 01/02 — such a group never becomes one
 * card. Every product of a group counts, active or not. Returns the counts for the log.
 */
export function ungroupMixedGroups(
  rows: ShopProductRow[],
  productTypes: ReadonlyMap<number, ProductType>,
  sectionById: ReadonlyMap<number, string | null>,
): { groups: number; products: number; mixed: MixedGroup[] } {
  const byGroup = new Map<string, ShopProductRow[]>();
  for (const r of rows) {
    if (r.variant_group === null) continue;
    const list = byGroup.get(r.variant_group);
    if (list) list.push(r);
    else byGroup.set(r.variant_group, [r]);
  }
  const props: Array<[string, (r: ShopProductRow) => unknown]> = [
    ['requires_license', (r) => r.requires_license],
    ['pickup_only', (r) => rowPickupOnly(r, productTypes.get(r.id) ?? 'standard')],
    ['age_min', (r) => r.age_min],
    ['section 01/02', (r) => PICKUP_ONLY_SECTIONS.has(sectionById.get(r.id) ?? '')],
  ];
  const mixed: MixedGroup[] = [];
  let groups = 0;
  let products = 0;
  for (const [group, members] of byGroup) {
    const differs = props.filter(([, get]) => new Set(members.map(get)).size > 1).map(([name]) => name);
    if (differs.length > 0) {
      for (const r of members) r.variant_group = null;
      mixed.push({ group, ids: members.map((r) => r.id).sort((a, b) => a - b), differs });
    } else {
      groups++;
      products += members.length;
    }
  }
  return { groups, products, mixed };
}
