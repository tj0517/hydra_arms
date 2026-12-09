/**
 * HA-3.03 — the catalogue as the variant scripts need it, read-only:
 * every record with SKU, name, tags, category, features and the two extra fields
 * „Grupa wariantów” / „Wariant”. Used by scripts/variant-candidates.ts and
 * scripts/variant-groups-write.ts (validation before a write, and the check after it).
 *
 * BaseLinker is read only through src/lib/baselinker/readonly.ts (getInventoryProductsList,
 * getInventoryProductsData), paced like the import and the audit.
 */

import * as fs from 'fs';
import * as path from 'path';
import { getInventoryProductsData, getInventoryProductsList } from '../../src/lib/baselinker/readonly';
import { readMarginRaw } from '../../xml-integration/margin';
import type { SizeFieldKeys } from '../../xml-integration/size-records';

const RATE_LIMIT_MS = 700; // BL ~100 req/min — same pacing as the import
const DATA_CHUNK = 250;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface VariantRecord {
  id: number;
  sku: string;
  ean: string;
  name: string;
  tags: string[];
  categoryId: number;
  features: Record<string, string>;
  variantGroup: string;
  variantLabel: string;
}

function strMap(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = String(x ?? '');
  return out;
}

/** Records by id. `ids` limits the data read to those ids (the list is still read in full when omitted). */
export async function loadVariantRecords(
  inventoryId: number,
  keys: SizeFieldKeys,
  log: (m: string) => void,
  ids?: readonly number[],
): Promise<Map<number, VariantRecord>> {
  let all: number[];
  if (ids) all = [...new Set(ids)];
  else {
    all = [];
    for (let page = 1; ; page++) {
      const products = await getInventoryProductsList(inventoryId, page);
      await sleep(RATE_LIMIT_MS);
      const entries = Object.keys(products);
      all.push(...entries.map(Number));
      log(`  products list page ${page}: ${entries.length}`);
      if (entries.length < 1000) break;
    }
  }
  const out = new Map<number, VariantRecord>();
  for (let i = 0; i < all.length; i += DATA_CHUNK) {
    const chunk = all.slice(i, i + DATA_CHUNK).map(String);
    const data = await getInventoryProductsData(inventoryId, chunk);
    await sleep(RATE_LIMIT_MS);
    for (const [id, raw] of Object.entries(data)) {
      const d = raw as unknown as Record<string, unknown> & { text_fields?: Record<string, unknown> };
      const tf = d.text_fields ?? {};
      out.set(Number(id), {
        id: Number(id),
        sku: String(d.sku ?? ''),
        ean: String(d.ean ?? '').trim(),
        name: String(tf.name ?? ''),
        tags: Array.isArray(d.tags) ? (d.tags as unknown[]).map(String) : [],
        categoryId: Number(d.category_id ?? 0),
        features: strMap(tf.features),
        // same read as audit-import.ts loadBL (HA-3.02)
        variantGroup: String(readMarginRaw(tf, keys.group) ?? '').trim(),
        variantLabel: String(readMarginRaw(tf, keys.label) ?? '').trim(),
      });
    }
    log(`  product data ${Math.min(i + DATA_CHUNK, all.length)}/${all.length}`);
  }
  return out;
}

/** BL category id → Hydra number (`06.02`) from xml-integration/hydra-categories.json, as the audit reads it. */
export function hydraNumById(root: string = process.cwd()): Map<number, string> {
  const file = path.join(root, 'xml-integration/hydra-categories.json');
  if (!fs.existsSync(file)) throw new Error('run from the repo root (xml-integration/hydra-categories.json)');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, number>;
  const out = new Map<number, string>();
  // audit-import.ts HydraTreeJson: number normalised without leading zeros
  for (const [num, id] of Object.entries(raw)) out.set(id, num.trim().replace(/^0+(?=\d)/, ''));
  return out;
}

/** „Grupa wariantów” value → ids of the records that carry it. */
export function slugOwners(records: Iterable<VariantRecord>): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const r of records) {
    if (!r.variantGroup) continue;
    const set = out.get(r.variantGroup) ?? new Set<number>();
    set.add(r.id);
    out.set(r.variantGroup, set);
  }
  return out;
}
