/**
 * BL → Supabase product sync — the body of `/api/shop/sync` with BaseLinker, Supabase and the
 * cache injected, so the publish gate and the error path can be tested against an in-memory
 * catalogue (src/lib/shop/__tests__/shopSync.test.ts). The route wires the real clients.
 */

import { extractBrand, getPrice, getWarehouseStock } from '@/lib/baselinker/client';
import type { BLCategory, BLProductDetail } from '@/lib/baselinker/types';
import { filterHydraCategories } from './categoryFilter';
import { computePermitFlags, indexCategories, resolveHydraSection } from './permitFlags';
import { isPublishable } from './publishGate';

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
  synced_at: string;
}

export type ShopSyncResult = { ok: true; log: string[] } | { ok: false; error: string; log: string[] };

export async function runShopSync(deps: ShopSyncDeps): Promise<ShopSyncResult> {
  const log: string[] = [];
  const now = deps.now ?? (() => new Date());

  try {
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

    let totalSynced = 0;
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
        const flags = computePermitFlags(tags, resolveHydraSection(p.category_id, catById));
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
          synced_at: now().toISOString(),
        };
      });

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
