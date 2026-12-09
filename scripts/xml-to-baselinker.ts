/**
 * XML feed → BaseLinker import (BL is the source of truth for products).
 *
 * Flow: feed XML → xml-integration/connectors (NormalizedProduct[]) → BaseLinker API.
 * Products land in the BL catalogue (BASELINKER_INVENTORY_ID); the existing
 * scripts/baselinker-sync.ts then replicates BL → Supabase for the frontend.
 * NOTE: this script never writes to Supabase — do NOT use xml-integration/engine.ts
 * for this path.
 *
 * Usage:
 *   npx tsx scripts/xml-to-baselinker.ts <kolba|sharg|spechurt> [import|sync] [--dry-run]
 *   npx tsx scripts/xml-to-baselinker.ts --dry-run           # all three suppliers
 *   npx tsx scripts/xml-to-baselinker.ts price-shared [--dry-run [--out=<dir>]]
 *
 *   price-shared      — HA-2.39: selling price + shared purchase price of records ≥ 2 suppliers
 *                       carry (own purchase groups > 0), from BL data only — no feed is fetched;
 *                       run after the last nightly sync (run-bl.sh all price-shared). --dry-run
 *                       reads only and prints the table; --out=<dir> also writes every row as CSV
 *
 *   import  (default) — full upsert: creates missing products, updates existing
 *                       (addInventoryProduct, 1 call/product — run rarely, e.g. weekly cron)
 *   sync              — stock + price refresh only for products already in BL
 *                       (updateInventoryProductsStock/Prices, batched — run often)
 *   --dry-run         — preview admitted/dropped counts per supplier and Hydra section,
 *                       no BL writes, no HA_ALLOW_PROD required
 *   --from-file=<connector>:<path> — dry-run only: read that connector's feed from a
 *                       local file instead of fetching it (e.g. Spechurt, IP-whitelisted
 *                       to the import server — see xml-integration/README.md)
 *   --sections=1,2    — dry-run only: print every permit-table row of those top-level
 *                       Hydra sections instead of the first 40 rows (HA-2.25 review)
 *
 * Key behaviours:
 *   - Upsert key (xml-integration/bl-match-key.ts, HA-2.28): EAN across suppliers first,
 *     then the SKU of the same supplier only — BL `sku` is `<SUPPLIER>-<feed sku>`
 *     (e.g. SHARG-139). A shared record keeps the SKU of the supplier that created it and
 *     carries every supplier's code as a parameter (`SKU Kolba` / `SKU Sharg` /
 *     `SKU Spechurt`) plus `Źródło opisu`; parameters are merged, never replaced
 *   - EAN (HA-2.38): compared as a GTIN-14 key (leading zeros do not matter), written as GTIN-13;
 *     a wrong check digit or length counts as no EAN and never blanks the record's EAN
 *   - Stock goes to a per-supplier warehouse: kolba → BASELINKER_WAREHOUSE_H1,
 *     sharg → _H2, spechurt → _H3
 *   - sync sets stock 0 in that warehouse on records carrying the supplier's code that today's
 *     feed lacks, unless the feed has < 90% of the previous successful sync's products
 *     (HA-2.38, count in ~/.hydra-feed-counts.json); `<supplier> sync --zero-preview` lists them
 *     read-only. Weight goes to BL in kg to the gram; a feed without weight keeps the record's
 *   - Selling price = price_purchase * (1 + markup%). Markup: the product's own „Marża %”
 *     extra field in BL when it holds a number 0–200 (HA-2.22, field ID in
 *     BASELINKER_EXTRA_FIELD_MARGIN), otherwise env per supplier (BASELINKER_MARKUP_KOLBA /
 *     _SHARG / _SPECHURT). The field is the client's: read, never written
 *     (xml-integration/margin.ts). Purchase price is written to the
 *     BASELINKER_PRICE_GROUP_PURCHASE price group
 *   - Own purchase groups (HA-2.39, BASELINKER_PRICE_GROUP_PURCHASE_KOLBA / _SHARG / _SPECHURT, all
 *     three or none): every matched record gets the supplier's purchase price in its own group; a
 *     shared record (≥ 2 own groups > 0) gets only that from import and sync — its selling and shared
 *     purchase price come from `price-shared` (xml-integration/shared-pricing.ts). None set = as before
 *   --only-bl-id=<id> — import of one supplier (or its --dry-run): only the feed product(s)
 *                       matched to that BL product are processed (HA-2.22 single-product test)
 *   - Sharg: the connector itself filters to defence categories (SHARG_DEFENCE_PATTERNS)
 *   - Rate limit: BL free plan ~100 req/min — 700 ms sleep between calls;
 *     on ERROR_BLOCKED_TOKEN blCall waits out the block and retries
 *   - Empty feed = error (HA-2.33, xml-integration/feed-guard.ts): an empty body or 0 parsed
 *     products is re-fetched FEED_RETRY_ATTEMPTS times, FEED_RETRY_DELAY_S apart (3 / 600 s;
 *     never for --from-file); then `[fatal] empty feed after N attempts`, exit 1 — in every
 *     mode, for every supplier. Only `--limit` may legitimately leave nothing to write.
 *
 * Categories & review tags (no auto-created supplier categories):
 *   - The BL category tree is built once by scripts/bl-build-categories.ts
 *     → xml-integration/hydra-categories.json ({ "3.4.3": <bl_category_id> })
 *   - Supplier category / brand / attribute → Hydra number via
 *     xml-integration/category-map.json (admin-maintained dictionary)
 *   - Dictionary hit on a LEAF        → that category  + tag `auto`
 *   - Hit on a PARENT / unsure rule   → that category  + tag `review`
 *   - No match                        → "00. DO PRZYPISANIA" + tag `flag`
 *   - Permit tags from the data table xml-integration/permit-rules.ts (HA-2.17,
 *     groups A–D of O-27): A → `permit`, B/D → `age_18`, C → `permit` +
 *     `permit_review` (pickup until the client decides). Branch 15 keeps
 *     `age_18` through that table.
 *   - Products are NOT auto-published: the frontend (baselinker-sync → Supabase)
 *     only shows products tagged `approved` — admin flips auto/review/flag →
 *     approved in BL (bulk, filtering by tag/warehouse/category). Re-imports
 *     preserve `approved`, `permit_off`, `permit_ok` and any other admin tags;
 *     `permit_off` / `permit_ok` also stop `permit_review` from coming back
 *     (xml-integration/import-tags.ts). The resolver itself lives in
 *     xml-integration/resolve-category.ts.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { assertExternalProd } from './lib/prodGuard';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), override: true });
// assertExternalProd is called inside runImport() and runSync() — NOT here.
// Dry-run reads feeds + optionally reads BL stock; it never writes to BL.

import type { NormalizedProduct } from '../xml-integration/types';
import { filterProduct } from '../xml-integration/assortment-filter';
import { ASSORTMENT_RULES } from '../xml-integration/assortment-rules';
import { HydraTreeFromTxt } from '../xml-integration/hydra-tree-txt';
import {
  resolveCategory,
  type CategoryMapFile,
  type HydraTreeLike,
  type ResolvedCategory,
  type StatusTag,
} from '../xml-integration/resolve-category';
import { computeImportTags } from '../xml-integration/import-tags';
import { permitGroupFor } from '../xml-integration/permit-rules';
import { fetchFeedWithRetry, retryPolicyFromEnv, type FeedAttempt } from '../xml-integration/feed-guard';
import { feedUrlForLog } from '../xml-integration/feed-url';
import {
  SUPPLIERS,
  addToMatchIndex,
  ambiguousEanWarning,
  dropAmbiguousEans,
  findBLMatch,
  invalidEans,
  planUpsert,
  type BLMatchIndex,
  type Supplier,
} from '../xml-integration/bl-match-key';
import {
  MARGIN_FIELD_ENV,
  MarginTally,
  chooseMargin,
  computeSellingPrice,
  marginFieldKey,
  readMarginRaw,
} from '../xml-integration/margin';
import {
  FEED_MIN_RATIO,
  loadExistingProducts as loadExistingProductsCore,
  loadIndexWithStock,
  matchedIds,
  zeroGate,
  planZeroing,
  numMap,
  pricingCsvRows,
  readMarginRaws,
  runSharedPricing,
  runSyncProcess,
  importUpsert,
  type ExistingRecord,
  type FeedCountStore,
  type GetProductsList,
  type WriteEnv,
} from '../xml-integration/bl-write';
import { PURCHASE_GROUP_ENV, loadPurchaseGroups, type PurchaseGroups } from '../xml-integration/shared-pricing';
import { toCsv } from '../xml-integration/import-audit';
import {
  SIZE_SUPPLIERS,
  VARIANT_GROUP_ENV,
  VARIANT_LABEL_ENV,
  expandSizeRecords,
  expansionLine,
  flattenedRecordId,
  forCategory,
  inheritTagsFor,
  loadSizeFieldConfig,
  sizeSectionLines,
  type SizeFieldKeys,
} from '../xml-integration/size-records';

const CONNECTOR_NAMES = SUPPLIERS;
type ConnectorName = Supplier;

// Per-supplier warehouse + markup — each wholesaler gets its own BL warehouse
const WAREHOUSE_ENV: Record<ConnectorName, string> = {
  kolba: 'BASELINKER_WAREHOUSE_H1',
  sharg: 'BASELINKER_WAREHOUSE_H2',
  spechurt: 'BASELINKER_WAREHOUSE_H3',
};
const MARKUP_ENV: Record<ConnectorName, string> = {
  kolba: 'BASELINKER_MARKUP_KOLBA',
  sharg: 'BASELINKER_MARKUP_SHARG',
  spechurt: 'BASELINKER_MARKUP_SPECHURT',
};

// BaseLinker free plan rate limit: ~100 req/min → keep under ~85 req/min.
// blCall additionally catches ERROR_BLOCKED_TOKEN and waits out the block.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RATE_LIMIT_MS = 700;
const INVALID_EAN_LINES = 20;

type Env = WriteEnv;

/** `text_fields` key of „Marża %” (HA-2.22), or null when unset. A malformed ID stops the run. */
function loadMarginKey(): string | null {
  try {
    return marginFieldKey(process.env[MARGIN_FIELD_ENV]);
  } catch (err) {
    console.error(`[error] ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
}

/**
 * HA-3.02: `text_fields` keys of „Grupa wariantów” / „Wariant”, or null when both IDs are unset (sizes
 * stay flattened, as before HA-3.02). One set, malformed or shared → the run stops.
 */
function loadSizeKeys(): SizeFieldKeys | null {
  const cfg = loadSizeFieldConfig(process.env);
  if (cfg.kind === 'invalid') {
    console.error(`[error] ${cfg.message}`);
    process.exit(1);
  }
  return cfg.kind === 'on' ? cfg.keys : null;
}

/** Full env validation — required for import and sync (write paths only). */
function loadWriteEnv(connectorName: ConnectorName): Env {
  const inventoryId = parseInt(process.env.BASELINKER_INVENTORY_ID ?? '35743', 10);
  if (isNaN(inventoryId)) {
    console.error('[error] BASELINKER_INVENTORY_ID must be set to a numeric BL inventory ID');
    console.error('        Find it in BaseLinker: Produkty → Ustawienia → Katalogi');
    process.exit(1);
  }

  const priceGroup = parseInt(process.env.BASELINKER_PRICE_GROUP ?? '', 10);
  if (isNaN(priceGroup)) {
    console.error('[error] BASELINKER_PRICE_GROUP must be set to the BL selling price group ID (numeric)');
    console.error('        Find it in BaseLinker: Produkty → Ustawienia → Grupy cenowe');
    console.error('        ⚠ If this was empty, all previously imported prices in BL will be 0 — re-run with correct value');
    process.exit(1);
  }

  const purchaseRaw = process.env.BASELINKER_PRICE_GROUP_PURCHASE;
  const priceGroupPurchase = purchaseRaw ? parseInt(purchaseRaw, 10) : null;
  if (!priceGroupPurchase) {
    console.warn('[warn] BASELINKER_PRICE_GROUP_PURCHASE not set — purchase prices will NOT be written to BL');
  }

  const warehouse = process.env[WAREHOUSE_ENV[connectorName]];
  if (!warehouse) {
    console.error(`[error] ${WAREHOUSE_ENV[connectorName]} must be set — each supplier writes stock to its own BL warehouse`);
    process.exit(1);
  }
  // Must be a regular BL warehouse ("bl_<id>") — BL rejects stock writes to
  // external/connect warehouses (e.g. "blconnect_…", "shop_…")
  if (!/^bl_\d+$/.test(warehouse)) {
    console.error(`[error] ${WAREHOUSE_ENV[connectorName]}="${warehouse}" is not a regular BL warehouse (expected format: bl_<id>)`);
    console.error('        External/connect warehouses reject stock updates. Use Produkty → Ustawienia → Magazyny.');
    process.exit(1);
  }

  const markupRaw = process.env[MARKUP_ENV[connectorName]];
  const markupPct = markupRaw ? parseFloat(markupRaw) : NaN;
  if (isNaN(markupPct)) {
    console.error(`[error] ${MARKUP_ENV[connectorName]} must be set (percent, e.g. 25 = purchase price + 25%)`);
    console.error('        Selling price is computed from the purchase price — never taken from the feed.');
    process.exit(1);
  }

  return { inventoryId, priceGroup, priceGroupPurchase, warehouse, markupPct, purchaseGroups: loadOwnPurchaseGroups(priceGroup, priceGroupPurchase) };
}

/**
 * HA-2.39 own purchase groups: all three IDs, or null when none is set (import and sync work as
 * before). Some set, a malformed or a reused ID → the run stops — a wrong ID must not be guessed.
 */
function loadOwnPurchaseGroups(priceGroup: number, priceGroupPurchase: number | null): PurchaseGroups | null {
  const r = loadPurchaseGroups(process.env, [priceGroup, priceGroupPurchase]);
  if (r.kind === 'invalid') {
    console.error(`[error] ${r.message}`);
    process.exit(1);
  }
  return r.kind === 'ok' ? r.groups : null;
}

/** Minimal env for dry-run: just the BL inventory ID. */
function loadDryRunEnv(): { inventoryId: number; hydraWarehouseId: string | null } {
  const inventoryId = parseInt(process.env.BASELINKER_INVENTORY_ID ?? '35743', 10);
  const hydraWarehouseId = process.env.BASELINKER_WAREHOUSE_HYDRA ?? null;

  if (hydraWarehouseId !== null && !/^bl_\d+$/.test(hydraWarehouseId)) {
    console.error(`[error] BASELINKER_WAREHOUSE_HYDRA="${hydraWarehouseId}" is not a valid BL warehouse (expected: bl_<id>)`);
    process.exit(1);
  }

  return { inventoryId, hydraWarehouseId };
}

// ── Pricing ───────────────────────────────────────────────────────────────────
// computeSellingPrice and the manual margin field: xml-integration/margin.ts (HA-2.22).

// ── Existing BL products: EAN → id, prefixed SKU → id (upsert key, no duplicates) ──
// The key itself (findBLMatch) lives in xml-integration/bl-match-key.ts and is shared by
// import, sync, dry-run and scripts/xml-feed-diagnostics.ts.

const loadExistingProducts = (getProductsList: GetProductsList, inventoryId: number): Promise<BLMatchIndex> =>
  loadExistingProductsCore(getProductsList, inventoryId, sleep, RATE_LIMIT_MS);

/** Existing `text_fields.features` of a BL product as a plain map (defensive: an empty one may come back as `[]`). */
function featuresOf(d: { text_fields?: { features?: unknown } }): Record<string, string> {
  const f = d.text_fields?.features;
  return f && typeof f === 'object' && !Array.isArray(f) ? (f as Record<string, string>) : {};
}

// ── Categories: dictionary lookup → Hydra tree number → BL category_id ───────
// No supplier categories are ever auto-created in BL. Mapping is admin-owned:
//   xml-integration/hydra-categories.json — built by scripts/bl-build-categories.ts
//   xml-integration/category-map.json     — supplier category/brand/rule → Hydra number

const HYDRA_CATEGORIES_PATH = path.resolve(process.cwd(), 'xml-integration/hydra-categories.json');
const HYDRA_TREE_TXT_PATH = path.resolve(process.cwd(), 'xml-integration/hydra-category-tree.txt');
const CATEGORY_MAP_PATH = path.resolve(process.cwd(), 'xml-integration/category-map.json');

const UNASSIGNED_NUM = '00'; // "00. DO PRZYPISANIA"

// Tag ownership (import-owned vs admin) and the permit tags live in
// xml-integration/import-tags.ts + permit-rules.ts (HA-2.17).

// Tree numbers appear with and without leading zero ("03" vs children "3.1")
const normNum = (n: string) => n.trim().replace(/^0+(?=\d)/, '');

class HydraTree implements HydraTreeLike {
  private byNum = new Map<string, number>();

  constructor(raw: Record<string, number>) {
    for (const [num, id] of Object.entries(raw)) this.byNum.set(normNum(num), id);
  }

  resolve(num: string): number | undefined {
    return this.byNum.get(normNum(num));
  }

  isLeaf(num: string): boolean {
    const prefix = `${normNum(num)}.`;
    for (const key of this.byNum.keys()) {
      if (key.startsWith(prefix)) return false;
    }
    return true;
  }

  get unassignedId(): number {
    const id = this.resolve(UNASSIGNED_NUM);
    if (id === undefined) {
      throw new Error('Category "00. DO PRZYPISANIA" missing from hydra-categories.json — re-run scripts/bl-build-categories.ts');
    }
    return id;
  }
}

function loadJson<T>(file: string, hint: string): T {
  if (!fs.existsSync(file)) {
    console.error(`[error] ${path.relative(process.cwd(), file)} not found — ${hint}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

// resolveCategory (product → Hydra number + status) and the tag functions were
// extracted to xml-integration/ in HA-2.17 so they can be unit-tested.

/** Per-tag counters for the import / dry-run summaries. */
function countPermitTags(tags: readonly string[], counts: Record<string, number>): void {
  for (const t of tags) {
    if (t === 'permit' || t === 'age_18' || t === 'permit_review') counts[t] = (counts[t] ?? 0) + 1;
  }
}

function formatPermitCounts(counts: Record<string, number>): string {
  return `permit ${counts.permit ?? 0} / age_18 ${counts.age_18 ?? 0} / permit_review ${counts.permit_review ?? 0}`;
}

// ── Payload: NormalizedProduct → BL addInventoryProduct product object ────────
// toBLProduct: xml-integration/bl-write.ts (HA-2.22) — it never sends the margin field.

// ── Fetch + parse feed via connector ──────────────────────────────────────────

/**
 * `sizes` (HA-3.02, both variant field IDs set): Sharg / Spechurt products with sizes are split into
 * one product per size BEFORE the ambiguous-EAN check, so import, sync, zero preview and dry-run all
 * see the same items. `out.raw` receives the feed as parsed (not split) — the dry-run's migration plan.
 */
async function fetchAndParse(connectorName: ConnectorName, fromFilePath?: string, sizes = false, out?: { raw?: NormalizedProduct[] }): Promise<NormalizedProduct[]> {
  // Dynamic import: connector configs build feed URLs from env at module load,
  // so dotenv must run first
  const { connectors } = await import('../xml-integration/connectors');
  const connector = connectors[connectorName];

  const attempt = async (): Promise<FeedAttempt<NormalizedProduct>> => {
    let xml: string;
    if (fromFilePath) {
      console.log(`\nReading feed from file: ${fromFilePath}…`);
      xml = fs.readFileSync(fromFilePath, 'utf8');
      console.log(`Read ${(xml.length / 1024 / 1024).toFixed(1)} MB`);
    } else {
      const url = connector.config.xml_url;
      console.log(`\nFetching feed: ${feedUrlForLog(url)}…`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Feed fetch failed: HTTP ${res.status} ${res.statusText}`);
      xml = await res.text();
      console.log(`Received ${(xml.length / 1024 / 1024).toFixed(1)} MB`);
    }
    const products = connector.parse(xml);
    console.log(`Parsed ${products.length} products`);
    return { xml, products };
  };

  // HA-2.33: an empty feed (empty body or 0 products — Spechurt during its regeneration
  // window) is re-fetched per FEED_RETRY_ATTEMPTS / FEED_RETRY_DELAY_S (3 / 600 s), never for
  // --from-file. After the last attempt EmptyFeedError reaches main().catch → `[fatal] empty
  // feed after N attempts`, exit 1 — run-bl.sh copies it into the journal's END result.
  const policy = retryPolicyFromEnv(process.env, { fromFile: fromFilePath !== undefined });
  const fetched = await fetchFeedWithRetry(attempt, policy, { sleep, warn: (line) => console.warn(line) });
  // Parameters by feed product id — merged before any split, so every size record carries them
  if (connectorName === 'sharg') {
    await mergeShargParameters(fetched.products, connector.config.extra as { gateway_url?: string });
  }
  if (out) out.raw = fetched.products;
  // HA-3.02: one product per size (Sharg / Spechurt) when the variant fields are configured
  const items = sizes ? expandSizeRecords(fetched.products, connectorName) : fetched.products;
  if (sizes) console.log(expansionLine(fetched.products.length, items));
  // D-E (HA-2.38): an EAN two items of this feed share is ambiguous — those items match by SKU only.
  // Done here, so import, sync, dry-run and the zeroing preview all see the same products.
  const { products, groups } = dropAmbiguousEans(items);
  const ambiguous = ambiguousEanWarning(groups);
  if (ambiguous) console.warn(ambiguous);

  // HA-2.38: an EAN with a wrong check digit or length counts as missing (match by SKU only)
  const invalid = invalidEans(products);
  if (invalid.length > 0) {
    console.warn(`[warn] ${invalid.length} products with an invalid EAN — treated as no EAN (matched by SKU only); first ${Math.min(invalid.length, INVALID_EAN_LINES)}:`);
    for (const { product, check } of invalid.slice(0, INVALID_EAN_LINES)) {
      console.warn(`  ${product.connector_sku} "${check.raw}" (${check.reason})`);
    }
  }

  return products;
}

/**
 * Fetch the Sharg parameters feed (via gateway manifest) and merge product
 * attributes into NormalizedProduct.features.
 * No-op if gateway_url is not configured or the fetch fails.
 */
async function mergeShargParameters(
  products: NormalizedProduct[],
  extra: { gateway_url?: string },
): Promise<void> {
  const gatewayUrl = extra?.gateway_url;
  if (!gatewayUrl) {
    console.warn('[sharg] SHARG_TOKEN_GATEWAY not set — product parameters will NOT be imported');
    return;
  }

  const { parseShargGateway, parseShargParameters } = await import('../xml-integration/connectors/sharg');

  // Step 1: fetch gateway manifest to get parameters_url
  let parametersUrl: string | null = null;
  try {
    console.log('\nFetching Sharg gateway manifest…');
    const gwRes = await fetch(gatewayUrl);
    if (!gwRes.ok) throw new Error(`HTTP ${gwRes.status}`);
    const gwXml = await gwRes.text();
    const manifest = parseShargGateway(gwXml);
    parametersUrl = manifest.parameters_url;
    if (!parametersUrl) {
      console.warn('[sharg] Gateway manifest has no parameters_url — skipping parameters');
      return;
    }
    console.log(`  parameters feed: ${feedUrlForLog(parametersUrl)}…`);
  } catch (err) {
    console.warn(`[sharg] Gateway fetch failed: ${err instanceof Error ? err.message : err} — skipping parameters`);
    return;
  }

  // Step 2: fetch and parse parameters feed
  let featuresMap: Map<string, Record<string, string>>;
  try {
    const paramRes = await fetch(parametersUrl);
    if (!paramRes.ok) throw new Error(`HTTP ${paramRes.status}`);
    const paramXml = await paramRes.text();
    console.log(`  parameters feed: ${(paramXml.length / 1024).toFixed(0)} KB`);
    featuresMap = parseShargParameters(paramXml);
    console.log(`  parsed parameters for ${featuresMap.size} products`);
  } catch (err) {
    console.warn(`[sharg] Parameters fetch failed: ${err instanceof Error ? err.message : err} — skipping parameters`);
    return;
  }

  // Step 3: merge into products (only those that passed the defence filter)
  let merged = 0;
  for (const p of products) {
    const params = featuresMap.get(p.connector_product_id);
    if (params) {
      p.features = { ...params, ...p.features };  // product-level fields win over params
      merged++;
    }
  }
  console.log(`  merged parameters into ${merged}/${products.length} defence products`);
}

// ── Mode: import — full upsert via addInventoryProduct ────────────────────────

async function runImport(connectorName: ConnectorName, env: Env, limit: number | null, onlyBlId: number | null): Promise<void> {
  assertExternalProd('BaseLinker');
  const bl = await import('../src/lib/baselinker/client');
  const marginKey = loadMarginKey();
  if (marginKey === null) {
    console.warn(`[warn] ${MARGIN_FIELD_ENV} not set — manual margins are NOT read, env markup for every product`);
  }

  const tree = new HydraTree(loadJson<Record<string, number>>(
    HYDRA_CATEGORIES_PATH,
    'run `npx tsx scripts/bl-build-categories.ts` first to build the Hydra tree in BL',
  ));
  // Also fails fast if "00. DO PRZYPISANIA" is missing from the tree
  console.log(`Hydra tree loaded, fallback "00. DO PRZYPISANIA" → BL ${tree.unassignedId}`);
  const categoryMap = loadJson<CategoryMapFile>(
    CATEGORY_MAP_PATH,
    'create the supplier→Hydra category dictionary (see xml-integration/category-map.json)',
  );

  // HA-3.02: both variant field IDs set = sizes as separate records (setting them = approval, D2)
  const sizeKeys = loadSizeKeys();
  console.log(sizeKeys
    ? `Sizes as separate records: ON („Grupa wariantów” ${sizeKeys.group}, „Wariant” ${sizeKeys.label})`
    : `Sizes as separate records: off (${VARIANT_GROUP_ENV} / ${VARIANT_LABEL_ENV} not set)`);
  let products = await fetchAndParse(connectorName, undefined, sizeKeys !== null);
  if (limit !== null) {
    products = products.filter((p) => (p.stock ?? 0) > 0).slice(0, limit);
    console.log(`Filtered to ${products.length} in-stock products (--limit=${limit})`);
  }
  // The feed itself was non-empty (fetchAndParse guarantees it) — only --limit can leave nothing
  if (products.length === 0) { console.log(`No in-stock products left after --limit=${limit} — nothing written.`); return; }

  console.log('\nLoading existing BL products (dedup index)…');
  const index = await loadExistingProducts(bl.getProductsList, env.inventoryId);
  console.log(`  ${index.total} products in BL (${index.byEan.size} with EAN)`);

  if (onlyBlId !== null) {
    products = products.filter((p) => findBLMatch(index, connectorName, p.ean, p.connector_sku)?.id === onlyBlId);
    console.log(`--only-bl-id=${onlyBlId}: ${products.length} feed product(s) of ${connectorName} matched to that BL product`);
    if (products.length === 0) {
      console.error(`[error] no ${connectorName} feed product matches BL product ${onlyBlId} (EAN, or SKU ${connectorName.toUpperCase()}-…) — nothing written`);
      process.exitCode = 1;
      return;
    }
  }

  // Resolve categories + status tags from the dictionary (no BL categories created here)
  const unknownNums = new Set<string>();
  const resolved = new Map<NormalizedProduct, ResolvedCategory>();
  const statusCounts: Record<StatusTag, number> = { auto: 0, review: 0, flag: 0 };
  for (const p of products) {
    // HA-3.02: a size record resolves as its feed product (category and tags of the product)
    const r = resolveCategory(forCategory(p), categoryMap, tree, unknownNums);
    resolved.set(p, r);
    statusCounts[r.status]++;
  }
  console.log(`\nCategory resolution: ${statusCounts.auto} auto (leaf), ${statusCounts.review} review (parent/unsure), ${statusCounts.flag} flag (→ 00. DO PRZYPISANIA)`);

  // ── Assortment filter ────────────────────────────────────────────────────────
  // Fetch Hydra own-warehouse stock for products already in BL.
  const hydraWarehouseId = process.env.BASELINKER_WAREHOUSE_HYDRA ?? null;
  if (!hydraWarehouseId) {
    console.warn('[assortment] BASELINKER_WAREHOUSE_HYDRA not set — Hydra own stock treated as 0');
    console.warn('             Own-stock path activates once the variable is added to .env.local');
  }
  const hydraStockById = new Map<number, number>();
  if (hydraWarehouseId) {
    const matchedIds = [...new Set(
      products.map((p) => findBLMatch(index, connectorName, p.ean, p.connector_sku)?.id).filter((id): id is number => id !== undefined),
    )];
    if (matchedIds.length > 0) {
      console.log(`\nFetching Hydra own-stock for ${matchedIds.length} matched products…`);
      for (let i = 0; i < matchedIds.length; i += 1000) {
        const chunk = matchedIds.slice(i, i + 1000).map(String);
        const stockData = await bl.getInventoryProductsStock(env.inventoryId, chunk);
        for (const [id, item] of Object.entries(stockData)) {
          hydraStockById.set(Number(id), item.stock?.[hydraWarehouseId] ?? 0);
        }
        await sleep(RATE_LIMIT_MS);
      }
    }
  }

  const filterCounts: Record<string, number> = {};
  const filteredProducts: NormalizedProduct[] = [];
  for (const p of products) {
    const r = resolved.get(p)!;
    const existingId = findBLMatch(index, connectorName, p.ean, p.connector_sku)?.id;
    const hydraOwnStock = existingId !== undefined ? (hydraStockById.get(existingId) ?? 0) : 0;
    // Filter price on the env markup: the margin field is read below, for admitted products
    // only. Matters only while ASSORTMENT_RULES.minPricePln > 0 (0 today). HA-3.01: a product
    // without a purchase price has price 0 here, so a minimum would drop it instead of tagging it.
    const { price } = computeSellingPrice(p, env.markupPct);
    const fr = filterProduct(p, r.hydraNum, p.stock ?? 0, hydraOwnStock, price, ASSORTMENT_RULES);
    filterCounts[fr.reason] = (filterCounts[fr.reason] ?? 0) + 1;
    if (fr.allowed) filteredProducts.push(p);
  }
  const admitted = filteredProducts.length;
  const dropped = products.length - admitted;
  console.log(`\nAssortment filter: ${admitted} admitted, ${dropped} dropped`);
  if (dropped > 0) {
    for (const [reason, count] of Object.entries(filterCounts).filter(([r]) => r !== 'ok')) {
      console.log(`  ${reason.padEnd(20)}: ${count}`);
    }
  }
  products = filteredProducts;
  if (onlyBlId !== null && products.length === 0) {
    console.error(`[error] BL product ${onlyBlId}: its feed product was dropped by the assortment filter (${Object.keys(filterCounts).filter((r) => r !== 'ok').join(', ')}) — nothing written; pick a product that is in stock`);
    process.exitCode = 1;
    return;
  }
  if (unknownNums.size > 0) {
    console.warn(`  ⚠ category-map.json points at numbers missing from hydra-categories.json: ${[...unknownNums].join(', ')}`);
  }

  // Fetch current tags, SKU and parameters of products we are about to update (matched ones
  // only, never the whole catalogue), so re-imports preserve `approved`, `permit_off`,
  // `permit_ok` and other admin tags (only IMPORT_OWNED_TAGS — auto/review/flag/age_18/permit/
  // permit_review — are ours), a shared record keeps its SKU and other suppliers' parameters
  // survive (bl-match-key.ts recordIdentity).
  const matchedIds = [...new Set([
    ...products.map((p) => findBLMatch(index, connectorName, p.ean, p.connector_sku)?.id),
    // HA-3.02: the old flattened record of every size — new size records inherit its admin tags
    ...(sizeKeys ? products.map((p) => flattenedRecordId(index, connectorName, p)) : []),
  ].filter((id): id is number => id !== undefined))];
  // The same read carries the client's „Marża %” field (HA-2.22) — read here, never written back.
  // …and the record's current prices: own purchase groups decide whether it is shared (HA-2.39)
  // …and its text fields: „Grupa wariantów” / „Wariant” are written only when empty (HA-3.02)
  const existingData = new Map<number, ExistingRecord>();
  if (matchedIds.length > 0) {
    console.log(`\nFetching tags, parameters and margin field of ${matchedIds.length} existing products (to preserve admin tags and other suppliers' parameters)…`);
    for (let i = 0; i < matchedIds.length; i += 100) {
      const chunk = matchedIds.slice(i, i + 100).map(String);
      const details = await bl.getProductsData(env.inventoryId, chunk);
      for (const [id, d] of Object.entries(details)) {
        existingData.set(Number(id), {
          tags: d.tags ?? [],
          sku: String(d.sku ?? ''),
          ean: String(d.ean ?? ''),
          weight: Number(d.weight ?? 0) || 0,
          features: featuresOf(d),
          prices: numMap(d.prices),
          marginRaw: marginKey !== null ? readMarginRaw(d.text_fields, marginKey) : undefined,
          textFields: d.text_fields,
        });
      }
      await sleep(RATE_LIMIT_MS);
    }
  }

  let created = 0, updated = 0, errors = 0, skippedNoData = 0, priceReview = 0, leftToPricing = 0;
  let sizeCreated = 0, sizeUpdated = 0, sizeInherited = 0;
  if (!env.purchaseGroups) {
    console.warn(`[warn] own purchase groups not configured (${Object.values(PURCHASE_GROUP_ENV).join(', ')}) — shared records: the last import sets the price, as before HA-2.39`);
  }
  const permitCounts: Record<string, number> = {};
  const marginTally = new MarginTally((line) => console.warn(`\n${line}`));

  console.log(`\nUpserting ${products.length} products (~${Math.ceil(products.length * RATE_LIMIT_MS / 60000)} min)…`);
  for (const p of products) {
    const r = resolved.get(p)!;
    const plan = planUpsert(findBLMatch(index, connectorName, p.ean, p.connector_sku)?.id, existingData);
    if (plan.kind === 'skip') {
      // Without the record's current SKU, parameters and tags the upsert would overwrite them
      errors++;
      skippedNoData++;
      console.warn(`\n  ⚠ ${p.connector_sku} (${p.name.slice(0, 50)}): BL product ${plan.id} not returned by getInventoryProductsData — skipped, nothing overwritten`);
      continue;
    }
    const existingId = plan.kind === 'update' ? plan.id : undefined;
    const existing = plan.kind === 'update' ? plan.existing : undefined;

    // xml-integration/bl-write.ts importUpsert — the per-product steps that were inline here:
    //   tags: admin tags (approved, permit_off, permit_ok, …) survive, ours are refreshed, permit_off /
    //     permit_ok suppress permit_review (import-tags.ts); a NEW size record starts from the admin
    //     tags of the old flattened record (HA-3.02 D3 A), an existing record from its own
    //   SKU `<SUPPLIER>-<feed sku>` (or the creating supplier's on a shared record), parameters merged;
    //   EAN and weight the feed's (HA-2.38); margin: the record's „Marża %” when valid, else env;
    //   HA-3.01: no purchase price → selling price 0 + `price_review`;
    //   HA-3.02: „Grupa wariantów” / „Wariant” of a size record, only into empty fields
    const inheritTags = sizeKeys && p.size && existing === undefined
      ? inheritTagsFor(p, index, connectorName, (id) => existingData.get(id)?.tags)
      : undefined;
    const { product, price, priceReview: inReview, shared, tags, identity, margin } = importUpsert(p, connectorName, env, r, existing, { keys: sizeKeys, inheritTags });
    countPermitTags(tags, permitCounts);
    if (p.size) {
      if (existing) sizeUpdated++;
      else sizeCreated++;
      if (inheritTags && inheritTags.length) sizeInherited++;
    }
    if (shared) leftToPricing++;
    if (inReview) priceReview++;
    else marginTally.note(existingId, margin);
    if (onlyBlId !== null) {
      console.log(`\n  BL ${onlyBlId} ${p.connector_sku}: purchase ${p.price_purchase ?? '—'}, margin ${inReview ? '— (no purchase price: price 0, tag price_review)' : `${margin.pct}% (${margin.source === 'field' ? 'field' : margin.rejected !== undefined ? `env — field "${margin.rejected}" rejected` : 'env'})`} → selling price ${shared ? `— (shared record: own purchase group only, the selling price is set by price-shared; ${price} if it were not)` : price}; text_fields sent:${Object.keys(product.text_fields as object).join(', ')}`);
    }

    try {
      const productId = await bl.addInventoryProduct(env.inventoryId, product, existingId);
      if (existingId !== undefined) {
        updated++;
      } else {
        created++;
        // Register the new product so intra-feed duplicates update instead of re-creating
        addToMatchIndex(index, productId, p.ean, identity.sku);
      }
      // A later repeat inside the feed merges with what was just written
      existingData.set(productId, {
        tags: product.tags as string[], sku: identity.sku, ean: identity.ean, weight: product.weight as number, features: identity.features,
        prices: { ...existing?.prices, ...(product.prices as Record<string, number>) }, marginRaw: existing?.marginRaw,
        textFields: { ...(existing?.textFields && typeof existing.textFields === 'object' ? existing.textFields : {}), ...(product.text_fields as object) },
      });
      process.stdout.write(existingId !== undefined ? '.' : '+');
    } catch (err) {
      errors++;
      console.warn(`\n  ⚠ ${p.connector_sku} (${p.name.slice(0, 50)}): ${err instanceof Error ? err.message : err}`);
    }
    await sleep(RATE_LIMIT_MS);
  }

  console.log(`\n\n✓ Import done: ${created} created, ${updated} updated, ${errors} errors`);
  console.log(`  skipped: ${skippedNoData} (no BL data — counted in errors, nothing overwritten)`);
  console.log(`  tags: ${statusCounts.auto} auto / ${statusCounts.review} review / ${statusCounts.flag} flag`);
  console.log(`  permit tags: ${formatPermitCounts(permitCounts)} (permit-rules.ts; permit_off/permit_ok in BL are kept)`);
  if (sizeKeys) console.log(`  size records: ${sizeCreated} created (${sizeInherited} with the flattened record's admin tags), ${sizeUpdated} updated — Group/Variant written only into empty fields`);
  if (marginKey !== null) console.log(`  ${marginTally.summary()}`);
  if (env.purchaseGroups) console.log(`  prices left to pricing (shared): ${leftToPricing} — ≥ 2 own purchase groups, own purchase group only (selling price: price-shared)`);
  if (priceReview > 0) {
    console.warn(`⚠ ${priceReview} products have no purchase price in the feed — selling price 0 and tag price_review (HA-3.01); the shop keeps them inactive until the feed sends a purchase price`);
  }
  console.log('\nNothing is auto-published. Next steps:');
  console.log('  1. In BL, review products by tag (flag → assign category, review → confirm) and bulk-tag them `approved`');
  console.log('  2. npx tsx scripts/baselinker-sync.ts — replicates BL → Supabase; only `approved` products go live\n');
}

// ── Mode: sync — bulk stock + price refresh for products already in BL ────────

async function runSync(connectorName: ConnectorName, env: Env, limit: number | null): Promise<void> {
  assertExternalProd('BaseLinker');
  const bl = await import('../src/lib/baselinker/client');
  // HA-3.02: stock and price per size with the import's key; a flattened record no size matches is
  // zeroed below by the HA-2.38 rule (D2: setting the field IDs is the approval)
  let products = await fetchAndParse(connectorName, undefined, loadSizeKeys() !== null);
  if (limit !== null) {
    products = products.filter((p) => (p.stock ?? 0) > 0).slice(0, limit);
    console.log(`Filtered to ${products.length} in-stock products (--limit=${limit})`);
  }
  // The feed itself was non-empty (fetchAndParse guarantees it) — only --limit can leave nothing
  if (products.length === 0) { console.log(`No in-stock products left after --limit=${limit} — nothing refreshed.`); return; }

  if (!env.purchaseGroups) {
    console.warn(`[warn] own purchase groups not configured (${Object.values(PURCHASE_GROUP_ENV).join(', ')}) — shared records: the last sync sets the price, as before HA-2.39`);
  }
  // Index → margin field (read-only client) → stock + price writes → zeroing: xml-integration/bl-write.ts.
  // runSyncProcess sets exit code 1 when the run is not ok (margin read failed, feed looks incomplete).
  const readonly = await import('../src/lib/baselinker/readonly');
  await runSyncProcess(products, connectorName, env, {
    getProductsList: bl.getProductsList,
    getProductsData: readonly.getInventoryProductsData,
    updateStock: bl.updateInventoryProductsStock,
    updatePrices: bl.updateInventoryProductsPrices,
    sleep,
    rateLimitMs: RATE_LIMIT_MS,
    marginKey: loadMarginKey(),
    log: (line) => console.log(line),
    warn: (line) => console.warn(line),
    tally: new MarginTally((line) => console.warn(line)),
    // HA-2.38: withdrawn products get stock 0 — never on a --limit run (the feed is cut on purpose)
    feedCounts: limit === null ? feedCountStore() : null,
  });
  if (limit !== null) console.log('  zeroing skipped (--limit: partial feed)');
}

// ── Withdrawn products: feed-count state file and the read-only preview (HA-2.38) ──

const FEED_COUNTS_ENV = 'HYDRA_FEED_COUNTS_FILE';

/**
 * `{ "<supplier>": { "products": N, "matched": M, "at": ISO } }` — counts of the last successful sync.
 * An entry without `matched` (written before the match valve) is read with matched = null: the next
 * sync zeroes nothing and stores both counts.
 */
function feedCountStore(): FeedCountStore & { file: string } {
  const file = process.env[FEED_COUNTS_ENV]?.trim() || path.join(os.homedir(), '.hydra-feed-counts.json');
  const load = (): Record<string, { products?: unknown; matched?: unknown }> => {
    if (!fs.existsSync(file)) return {};
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      console.warn(`[warn] ${file} is not valid JSON — treated as no history (nothing zeroed this run)`);
      return {};
    }
  };
  return {
    file,
    read: (s) => {
      const e = load()[s];
      const n = e?.products;
      if (typeof n !== 'number' || n <= 0) return null;
      const m = e?.matched;
      return { products: n, matched: typeof m === 'number' && m >= 0 ? m : null };
    },
    write: (s, counts) => {
      const all = { ...load(), [s]: { products: counts.products, matched: counts.matched, at: new Date().toISOString() } };
      const tmp = `${file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, file); // atomic: a crash leaves the old file, never half of one
    },
  };
}

/** `<supplier> sync --zero-preview`: which records the next sync would set to 0 — reads only, writes nothing (not even the state file). */
async function runZeroPreview(connectorName: ConnectorName, env: Env): Promise<void> {
  const readonly = await import('../src/lib/baselinker/readonly');
  // the same items the sync sees (HA-3.02: split into sizes when the field IDs are set)
  const products = await fetchAndParse(connectorName, undefined, loadSizeKeys() !== null);
  const store = feedCountStore();
  const previous = store.read(connectorName);
  console.log('\nLoading existing BL products (read-only)…');
  const { index, listed } = await loadIndexWithStock(readonly.getInventoryProductsList, env.inventoryId, sleep, RATE_LIMIT_MS);
  console.log(`  ${index.total} products in BL`);
  // The same two valves the sync applies: feed size and matched records vs the last successful sync
  const matched = matchedIds(products, connectorName, index).length;
  const gate = zeroGate(products.length, matched, previous);
  await sleep(RATE_LIMIT_MS);
  const z = await planZeroing(products, connectorName, env, index, listed, readonly.getInventoryProductsData, sleep, RATE_LIMIT_MS);
  const count = (reason: string) => z.rows.filter((r) => r.reason === reason).length;
  const stockRows = z.rows.filter((r) => r.stock > 0);
  const own = env.purchaseGroups ? ` or own purchase price > 0 (group ${env.purchaseGroups[connectorName]})` : '';
  console.log(`\nCandidates (stock > 0 in ${env.warehouse}${own}, not matched by today's feed): ${z.candidates}; to zero: ${z.rows.length} (${connectorName} code missing from the feed: ${count('code_missing')}, item matched elsewhere: ${count('matched_elsewhere')}${env.purchaseGroups ? `, not matched any more: ${count('not_matched')}` : ''})`);
  if (env.purchaseGroups) console.log(`  stock to 0: ${stockRows.length}; own purchase price to 0: ${z.rows.filter((r) => r.ownPurchase > 0).length}`);
  if (z.rows.length > 0) {
    console.log(`  ${'BL id'.padEnd(10)} ${'sku'.padEnd(22)} ${'code'.padEnd(14)} ${'stock'.padStart(5)} ${'own buy'.padStart(9)} ${'approved'.padEnd(8)} ${'reason'.padEnd(34)} name`);
    for (const r of z.rows) {
      const reason = r.reason === 'code_missing' ? 'code missing' : r.reason === 'not_matched' ? 'not matched by the feed any more' : `item matched elsewhere → ${r.movedTo}`;
      console.log(`  ${String(r.id).padEnd(10)} ${r.sku.slice(0, 22).padEnd(22)} ${(r.code || '—').slice(0, 14).padEnd(14)} ${String(r.stock).padStart(5)} ${(r.ownPurchase > 0 ? r.ownPurchase.toFixed(2) : '—').padStart(9)} ${(r.approved ? 'yes' : 'no').padEnd(8)} ${reason.padEnd(34)} ${r.name.slice(0, 60)}`);
    }
  }
  const valve = (now: number, before: number | null | undefined) =>
    before === null || before === undefined ? 'no previous count' : now < before * FEED_MIN_RATIO ? `INCOMPLETE (< ${FEED_MIN_RATIO * 100}%)` : 'ok';
  console.log(`\nfeed: ${products.length} products; previous successful sync: ${previous?.products ?? 'none'} — ${valve(products.length, previous?.products)} (${store.file})`);
  console.log(`matched: ${matched} BL records; previous successful sync: ${previous?.matched ?? 'none'} — ${valve(matched, previous?.matched)}`);
  if (gate.kind === 'feed_incomplete') console.log(`[error] feed looks incomplete: ${products.length} < ${FEED_MIN_RATIO * 100}% of ${gate.previous} — the sync would zero and clear nothing and exit 1`);
  else if (gate.kind === 'matches_incomplete') console.log(`[error] matches look incomplete: ${matched} < ${FEED_MIN_RATIO * 100}% of ${gate.previous} — the sync would zero and clear nothing and exit 1`);
  else if (gate.kind === 'first') console.log(`verdict: no previous ${gate.what === 'feed' ? 'feed' : 'match'} count — the next sync zeroes nothing and stores both counts`);
  else console.log(`verdict: the next sync would zero ${stockRows.length} (approved: ${stockRows.filter((r) => r.approved).length}) in ${env.warehouse} only` +
    (env.purchaseGroups ? `; own purchase cleared: ${z.rows.filter((r) => r.ownPurchase > 0).length}` : ''));
  console.log('Preview only — nothing written to BaseLinker or to the state file.');
}

// ── Mode: price-shared — selling price of shared records (HA-2.39) ─────────────

/**
 * `price-shared [--dry-run [--out=<dir>]]`: BL data only (list + product data), no feed. Refuses to
 * run without the catalogue, the selling and shared purchase group, all three own purchase groups,
 * warehouses and markups — every one is needed to pick the supplier and price the record.
 */
async function runPriceShared(dryRun: boolean, outDir: string | null): Promise<void> {
  const refuse = (msg: string): never => {
    console.error(`[error] ${msg} — price-shared did not run`);
    process.exit(1);
  };
  if (!process.env.BASELINKER_TOKEN) refuse('BASELINKER_TOKEN must be set');
  const int = (name: string) => parseInt(process.env[name] ?? '', 10);
  const inventoryId = int('BASELINKER_INVENTORY_ID');
  if (isNaN(inventoryId)) refuse('BASELINKER_INVENTORY_ID must be set (no default catalogue for pricing)');
  const saleGroup = int('BASELINKER_PRICE_GROUP');
  const purchaseGroup = int('BASELINKER_PRICE_GROUP_PURCHASE');
  if (isNaN(saleGroup) || isNaN(purchaseGroup)) refuse('BASELINKER_PRICE_GROUP and BASELINKER_PRICE_GROUP_PURCHASE must be set');
  const groups = loadPurchaseGroups(process.env, [saleGroup, purchaseGroup]);
  if (groups.kind === 'unset') refuse(`own purchase groups not configured (${Object.values(PURCHASE_GROUP_ENV).join(', ')})`);
  if (groups.kind === 'invalid') refuse(groups.message);
  const warehouses = {} as Record<ConnectorName, string>;
  const markup = {} as Record<ConnectorName, number>;
  for (const s of CONNECTOR_NAMES) {
    const wh = process.env[WAREHOUSE_ENV[s]] ?? '';
    if (!/^bl_\d+$/.test(wh)) refuse(`${WAREHOUSE_ENV[s]} must be a regular BL warehouse (bl_<id>) — stock per supplier decides the price`);
    warehouses[s] = wh;
    const m = parseFloat(process.env[MARKUP_ENV[s]] ?? '');
    if (isNaN(m)) refuse(`${MARKUP_ENV[s]} must be set — the chosen supplier's markup applies when the margin field is empty`);
    markup[s] = m;
  }
  const own = (groups as { kind: 'ok'; groups: PurchaseGroups }).groups;
  const marginKey = loadMarginKey();

  console.log(`\nShared records → selling price (price-shared${dryRun ? ', dry-run' : ''})`);
  console.log(`  inventory : ${inventoryId}`);
  console.log(`  price grp : ${saleGroup} (sale) / ${purchaseGroup} (shared purchase) / own purchase: ${CONNECTOR_NAMES.map((s) => `${s} ${own[s]}`).join(', ')}`);
  console.log(`  warehouses: ${CONNECTOR_NAMES.map((s) => `${s} ${warehouses[s]}`).join(', ')}`);
  console.log(`  markup    : ${CONNECTOR_NAMES.map((s) => `${s} +${markup[s]}%`).join(', ')} (env of the chosen supplier; the product's „Marża %” field wins when set)`);
  console.log(`  margin fld: ${marginKey ?? '— (not set)'}`);
  console.log('  rule      : cheapest own purchase price among suppliers with stock in their warehouse; none in stock → cheapest overall; tie → kolba, sharg, spechurt');

  const readonly = await import('../src/lib/baselinker/readonly');
  let updatePrices: Parameters<typeof runSharedPricing>[1]['updatePrices'] = null;
  if (!dryRun) {
    assertExternalProd('BaseLinker');
    updatePrices = (await import('../src/lib/baselinker/client')).updateInventoryProductsPrices;
  }
  const res = await runSharedPricing(
    { inventoryId, groups: own, warehouses, saleGroup, purchaseGroup, markup },
    {
      getProductsList: readonly.getInventoryProductsList,
      getProductsData: readonly.getInventoryProductsData,
      updatePrices,
      sleep,
      rateLimitMs: RATE_LIMIT_MS,
      marginKey,
      log: (line) => console.log(line),
      warn: (line) => console.warn(line),
      tally: new MarginTally((line) => console.warn(line)),
    },
  );
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, 'wycena-wspolne.csv');
    const csv = pricingCsvRows(res.rows);
    fs.writeFileSync(file, toCsv(csv.headers, csv.rows), { mode: 0o600 });
    console.log(`\nAll ${res.rows.length} rows: ${file}`);
  }
  if (!res.ok) process.exitCode = 1;
}

// ── Mode: dry-run — filter preview, no BL writes ──────────────────────────────

const SECTION_LABELS: Record<string, string> = {
  '1':  'Broń palna',          '2':  'Amunicja',              '3':  'Optyka',
  '4':  'Części i tuning',     '5':  'Magazynki',             '6':  'Oporządzenie',
  '7':  'Czyszczenie',         '8':  '—',                     '9':  'Ochrona',
  '10': 'Akcesoria strzel.',   '11': 'Wiatrówki',             '12': 'Odzież/Obuwie',
  '13': 'Noże/Multitoole',     '14': 'Survival/Medycyna',     '15': 'Samoobrona',
  '0':  'DO PRZYPISANIA',
};

/** HA-3.02 dry-run section (xml-integration/size-records.ts sizeSectionLines). Read-only; no URLs printed. */
function printSizeSection(
  supplier: ConnectorName,
  keys: SizeFieldKeys | null,
  rawFeed: readonly NormalizedProduct[],
  index: BLMatchIndex | null,
  admits: (p: NormalizedProduct) => boolean,
  markupPct: number | null,
): void {
  const split = dropAmbiguousEans(expandSizeRecords(rawFeed, supplier)).products;
  const price = (purchase: number | null) => {
    if (markupPct === null) return null;
    const r = computeSellingPrice({ price_purchase: purchase, price_gross: 0 }, markupPct);
    return r.priceReview ? null : r.price;
  };
  for (const line of sizeSectionLines(supplier, keys !== null, rawFeed, index, admits, price, split)) console.log(line);
}

async function runDryRun(
  connectors: readonly ConnectorName[],
  limit: number | null,
  fromFile: { connector: ConnectorName; path: string } | null,
  sections: ReadonlySet<string> | null = null,
  onlyBlId: number | null = null,
): Promise<void> {
  const { inventoryId, hydraWarehouseId } = loadDryRunEnv();
  // HA-2.22: margin preview (field read, price before/after) needs the field ID and BL access;
  // --only-bl-id needs the BL index. All of it read-only.
  const marginKey = loadMarginKey();
  const hasToken = Boolean(process.env.BASELINKER_TOKEN);
  if (onlyBlId !== null && !hasToken) {
    console.error('[error] --only-bl-id needs BASELINKER_TOKEN (the BL index is read to find the product)');
    process.exit(1);
  }
  if (marginKey === null) console.warn(`[dry-run] ${MARGIN_FIELD_ENV} not set — margin preview skipped`);
  else if (!hasToken) console.warn('[dry-run] BASELINKER_TOKEN not set — margin preview skipped (it reads the field from BL)');
  const marginPreview = marginKey !== null && hasToken;
  // HA-3.02: the size section needs the BL index for the migration plan (read-only list)
  const sizeKeys = loadSizeKeys();
  const sizePlan = hasToken && connectors.some((c) => SIZE_SUPPLIERS.includes(c));
  const salePriceGroupRaw = parseInt(process.env.BASELINKER_PRICE_GROUP ?? '', 10);
  const salePriceGroup = isNaN(salePriceGroupRaw) ? null : salePriceGroupRaw;

  if (!hydraWarehouseId) {
    console.warn('[dry-run] BASELINKER_WAREHOUSE_HYDRA not set — Hydra own stock treated as 0 for all products');
    console.warn('          Own-stock path activates once the variable is added to .env.local');
  } else if (!process.env.BASELINKER_TOKEN) {
    console.error('[error] BASELINKER_WAREHOUSE_HYDRA is set but BASELINKER_TOKEN is missing');
    process.exit(1);
  }

  if (!fs.existsSync(HYDRA_TREE_TXT_PATH)) {
    console.error('[error] xml-integration/hydra-category-tree.txt not found');
    process.exit(1);
  }
  const treeFromTxt = new HydraTreeFromTxt(fs.readFileSync(HYDRA_TREE_TXT_PATH, 'utf8'));
  const tree = treeFromTxt as unknown as HydraTree;
  console.log(`Hydra tree: ${treeFromTxt.size} nodes (from hydra-category-tree.txt)`);
  const categoryMap = loadJson<CategoryMapFile>(CATEGORY_MAP_PATH, 'see xml-integration/category-map.json');

  // Load BL index once (needed for own-stock lookup, re-used across connectors)
  let blIndex: BLMatchIndex | null = null;
  let blReadCalls = 0;
  if (hydraWarehouseId || marginPreview || onlyBlId !== null || sizePlan) {
    const readonly = await import('../src/lib/baselinker/readonly');
    console.log('\nLoading BL product index (own stock / margin preview / --only-bl-id / size migration plan)…');
    blIndex = await loadExistingProducts(readonly.getInventoryProductsList, inventoryId);
    blReadCalls += Math.ceil(blIndex.total / 1000) || 1;
    console.log(`  ${blIndex.total} products in BL`);
  }

  const summary: Array<{ connector: string; feed: number; admitted: number; dropped: number }> = [];
  const sectionAdmitted: Record<string, number> = {};
  const totalDropReasons: Record<string, number> = {};
  const totalUnknownNums = new Set<string>();
  let totalFlagCount = 0;

  for (const connectorName of connectors) {
    console.log(`\n─── ${connectorName.toUpperCase()} ───`);
    const filePath = fromFile && fromFile.connector === connectorName ? fromFile.path : undefined;
    // HA-3.02: with both field IDs set the preview runs on size records, like the import; the size
    // section below shows the split either way (D2: the list must be seen before the IDs are set)
    const sizeOut: { raw?: NormalizedProduct[] } = {};
    let products = limit !== null
      ? (await fetchAndParse(connectorName, filePath, sizeKeys !== null, sizeOut)).slice(0, limit)
      : await fetchAndParse(connectorName, filePath, sizeKeys !== null, sizeOut);
    if (onlyBlId !== null && blIndex) {
      products = products.filter((p) => findBLMatch(blIndex!, connectorName, p.ean, p.connector_sku)?.id === onlyBlId);
      console.log(`  --only-bl-id=${onlyBlId}: ${products.length} feed product(s) matched to that BL product`);
      const readonly = await import('../src/lib/baselinker/readonly');
      await sleep(RATE_LIMIT_MS);
      const d = (await readonly.getInventoryProductsData(inventoryId, [String(onlyBlId)]))[String(onlyBlId)];
      blReadCalls++;
      if (!d) {
        console.log(`  BL product ${onlyBlId}: not returned by getInventoryProductsData (wrong ID or other catalogue)`);
      } else {
        const tf = (d.text_fields ?? {}) as Record<string, unknown>;
        const extra = Object.entries(tf).filter(([k]) => k.startsWith('extra_field_'));
        console.log(`  BL product ${onlyBlId} extra fields: ${extra.length ? extra.map(([k, v]) => `${k}="${String(v).slice(0, 40)}"`).join(', ') : 'none set'}`);
        if (salePriceGroup !== null) console.log(`  BL product ${onlyBlId} selling price (group ${salePriceGroup}): ${(d.prices as Record<string, number> | undefined)?.[salePriceGroup] ?? '—'}`);
      }
    }

    // Fetch Hydra own-stock for matched products in this feed
    const hydraStockById = new Map<number, number>();
    if (hydraWarehouseId && blIndex) {
      const bl = await import('../src/lib/baselinker/readonly');
      const matchedIds = [...new Set(
        products.map((p) => findBLMatch(blIndex!, connectorName, p.ean, p.connector_sku)?.id).filter((id): id is number => id !== undefined),
      )];
      if (matchedIds.length > 0) {
        console.log(`  Fetching own-stock for ${matchedIds.length} matched products…`);
        for (let i = 0; i < matchedIds.length; i += 1000) {
          const chunk = matchedIds.slice(i, i + 1000).map(String);
          const stockData = await bl.getInventoryProductsStock(inventoryId, chunk);
          blReadCalls++;
          for (const [id, item] of Object.entries(stockData)) {
            hydraStockById.set(Number(id), item.stock?.[hydraWarehouseId] ?? 0);
          }
          await sleep(RATE_LIMIT_MS);
        }
      }
    }

    const markupRaw = process.env[MARKUP_ENV[connectorName]];
    const markupPct = markupRaw ? parseFloat(markupRaw) : NaN;
    if (isNaN(markupPct) && ASSORTMENT_RULES.minPricePln > 0) {
      console.warn(`[dry-run] ${MARKUP_ENV[connectorName]} not set — price filter skipped for ${connectorName} (minPricePln=${ASSORTMENT_RULES.minPricePln})`);
    }

    // Margin preview (HA-2.22): the same read the sync makes — every matched product, field +
    // current selling price — and the price the next sync would write. Read-only.
    if (marginPreview && blIndex && products.length > 0) {
      if (isNaN(markupPct)) {
        console.warn(`  [dry-run] ${MARKUP_ENV[connectorName]} not set — margin preview skipped for ${connectorName}`);
      } else {
        const readonly = await import('../src/lib/baselinker/readonly');
        const ids = [...new Set(
          products.map((p) => findBLMatch(blIndex!, connectorName, p.ean, p.connector_sku)?.id).filter((id): id is number => id !== undefined),
        )];
        await sleep(RATE_LIMIT_MS);
        const read = await readMarginRaws(ids, readonly.getInventoryProductsData, inventoryId, marginKey!, salePriceGroup, sleep, RATE_LIMIT_MS);
        blReadCalls += read.calls;
        console.log(`  margin field read (${marginKey}): ${read.raw.size}/${ids.length} matched products, ${read.calls} calls, ${(read.ms / 1000).toFixed(1)} s — the sync makes the same read`);

        const tally = new MarginTally((line) => console.warn(`  ${line}`));
        type Row = { id: number; sku: string; purchase: number; pct: number; source: string; before: number | null; after: number; rank: number };
        const rows: Row[] = [];
        const seen = new Set<number>();
        for (const p of products) {
          const id = findBLMatch(blIndex, connectorName, p.ean, p.connector_sku)?.id;
          if (id === undefined || seen.has(id) || !read.raw.has(id)) continue;
          seen.add(id);
          const choice = chooseMargin(read.raw.get(id), markupPct);
          const { price, priceReview } = computeSellingPrice(p, choice.pct);
          if (priceReview) continue; // no purchase price — no selling price at all (HA-3.01)
          tally.note(id, choice);
          rows.push({
            id,
            sku: p.connector_sku ?? p.connector_product_id,
            purchase: p.price_purchase!,
            pct: choice.pct,
            source: choice.source === 'field' ? 'pole' : choice.rejected !== undefined ? `env (pole „${choice.rejected.slice(0, 12)}” odrzucone)` : 'env',
            before: read.salePrice.get(id) ?? null,
            after: price,
            rank: choice.source === 'field' ? 0 : choice.rejected !== undefined ? 1 : 2,
          });
        }
        console.log(`  ${tally.summary()}`);
        const DRY_RUN_MARGIN_ROWS = 15;
        // Field and rejected rows first, then env rows — at least 5 rows whenever there are 5
        const shown = [...rows].sort((a, b) => a.rank - b.rank).slice(0, Math.max(DRY_RUN_MARGIN_ROWS, rows.filter((r) => r.rank < 2).length));
        if (shown.length > 0) {
          console.log(`  ${'BL id'.padEnd(10)} ${'sku'.padEnd(16)} ${'zakup'.padStart(9)} ${'marża'.padStart(6)} ${'źródło'.padEnd(32)} ${'cena przed'.padStart(10)} ${'cena po'.padStart(9)}`);
          for (const r of shown) {
            console.log(`  ${String(r.id).padEnd(10)} ${r.sku.slice(0, 16).padEnd(16)} ${r.purchase.toFixed(2).padStart(9)} ${`${r.pct}%`.padStart(6)} ${r.source.padEnd(32)} ${(r.before === null ? '—' : r.before.toFixed(2)).padStart(10)} ${r.after.toFixed(2).padStart(9)}`);
          }
          if (rows.length > shown.length) console.log(`  … ${rows.length - shown.length} more on env markup`);
        }
      }
    }

    const unknownNums = new Set<string>();
    let admitted = 0;
    let flagCount = 0;
    const dropReasons: Record<string, number> = {};
    const permitCounts: Record<string, number> = {};
    const permitRows: Array<{ sku: string; name: string; hydra: string; group: string; tags: string }> = [];

    for (const p of products) {
      const r = resolveCategory(forCategory(p), categoryMap, tree, unknownNums);
      if (r.status === 'flag') flagCount++;
      // Tags as a fresh import would write them (no BL read: existing admin
      // tags are not merged in dry-run — permit_off/permit_ok are a BL-side fact)
      const tags = computeImportTags(r);
      countPermitTags(tags, permitCounts);
      const group = permitGroupFor(r.hydraNum);
      if (group) {
        permitRows.push({
          sku: p.connector_sku ?? p.connector_product_id,
          name: p.name.slice(0, 44),
          hydra: r.hydraNum ?? '00',
          group,
          tags: tags.join(','),
        });
      }
      const existingId = blIndex ? findBLMatch(blIndex, connectorName, p.ean, p.connector_sku)?.id : undefined;
      const hydraOwnStock = existingId !== undefined ? (hydraStockById.get(existingId) ?? 0) : 0;
      // Selling price = purchase price + markup (same formula as import).
      // Falls back to feed gross price when markup env var is not set.
      const price = !isNaN(markupPct) ? computeSellingPrice(p, markupPct).price : (p.price_purchase ?? p.price_gross);
      const fr = filterProduct(p, r.hydraNum, p.stock ?? 0, hydraOwnStock, price, ASSORTMENT_RULES);

      if (fr.allowed) {
        admitted++;
        const section = r.hydraNum ? normNum(r.hydraNum).split('.')[0] : '0';
        sectionAdmitted[section] = (sectionAdmitted[section] ?? 0) + 1;
      } else {
        dropReasons[fr.reason] = (dropReasons[fr.reason] ?? 0) + 1;
        totalDropReasons[fr.reason] = (totalDropReasons[fr.reason] ?? 0) + 1;
      }
    }
    for (const n of unknownNums) totalUnknownNums.add(n);
    totalFlagCount += flagCount;

    const dropped = products.length - admitted;
    console.log(`  feed: ${products.length}  →  admitted: ${admitted}  dropped: ${dropped}`);
    for (const [reason, count] of Object.entries(dropReasons)) {
      console.log(`    ${reason.padEnd(20)}: ${count}`);
    }
    if (flagCount > 0) {
      console.log(`  no category mapping (→ DO PRZYPISANIA): ${flagCount}`);
    }
    if (unknownNums.size > 0) {
      console.log(`  dict nums not in tree: ${[...unknownNums].sort().join(', ')}`);
    }
    // Permit tags (HA-2.17) — per group counts + per-product table (first rows)
    console.log(`  permit tags: ${formatPermitCounts(permitCounts)}`);
    if (permitRows.length > 0) {
      const groupCounts: Record<string, number> = {};
      for (const row of permitRows) groupCounts[row.group] = (groupCounts[row.group] ?? 0) + 1;
      console.log(`  permit groups: ${['A', 'B', 'C', 'D'].map((g) => `${g}=${groupCounts[g] ?? 0}`).join(' ')}`);
      const DRY_RUN_PERMIT_ROWS = 40;
      // --sections=1,2 (HA-2.25): every row of the chosen top-level sections, no cap
      const shown = sections
        ? permitRows.filter((row) => sections.has(normNum(row.hydra).split('.')[0]))
        : permitRows.slice(0, DRY_RUN_PERMIT_ROWS);
      if (sections) console.log(`  permit rows (sections ${[...sections].join(',')}): ${shown.length} of ${permitRows.length}`);
      console.log(`  ${'sku'.padEnd(16)} ${'product'.padEnd(44)} ${'hydra'.padEnd(7)} grp   tags`);
      for (const row of shown) {
        console.log(`  ${row.sku.padEnd(16)} ${row.name.padEnd(44)} ${row.hydra.padEnd(7)} ${row.group.padEnd(5)} ${row.tags}`);
      }
      if (!sections && permitRows.length > DRY_RUN_PERMIT_ROWS) {
        console.log(`  … ${permitRows.length - DRY_RUN_PERMIT_ROWS} more (use --limit to narrow, or --sections=1,2 for every row of those sections)`);
      }
    }
    if (SIZE_SUPPLIERS.includes(connectorName)) {
      printSizeSection(connectorName, sizeKeys, limit !== null ? (sizeOut.raw ?? []).slice(0, limit) : (sizeOut.raw ?? []), blIndex, (p) => {
        const r = resolveCategory(forCategory(p), categoryMap, tree, new Set<string>());
        const id = blIndex ? findBLMatch(blIndex, connectorName, p.ean, p.connector_sku)?.id : undefined;
        const own = id !== undefined ? (hydraStockById.get(id) ?? 0) : 0;
        const price = !isNaN(markupPct) ? computeSellingPrice(p, markupPct).price : (p.price_purchase ?? p.price_gross);
        return filterProduct(p, r.hydraNum, p.stock ?? 0, own, price, ASSORTMENT_RULES).allowed;
      }, isNaN(markupPct) ? null : markupPct);
    }
    summary.push({ connector: connectorName, feed: products.length, admitted, dropped });
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(54));
  console.log('DRY-RUN SUMMARY');
  console.log('═'.repeat(54));
  const totalFeed = summary.reduce((s, r) => s + r.feed, 0);
  const totalAdmitted = summary.reduce((s, r) => s + r.admitted, 0);
  const totalDropped = summary.reduce((s, r) => s + r.dropped, 0);
  console.log(`${'TOTAL'.padEnd(12)} feed: ${totalFeed}   admitted: ${totalAdmitted}   dropped: ${totalDropped}`);
  for (const r of summary) {
    console.log(`  ${r.connector.padEnd(10)} feed: ${String(r.feed).padStart(6)}   admitted: ${String(r.admitted).padStart(6)}   dropped: ${String(r.dropped).padStart(6)}`);
  }

  if (totalAdmitted > 0) {
    console.log('\nAdmitted by Hydra section (top-level):');
    for (const [sec, count] of Object.entries(sectionAdmitted).sort((a, b) => Number(a[0]) - Number(b[0]))) {
      const label = SECTION_LABELS[sec] ?? sec;
      console.log(`  ${sec.padEnd(3)} ${label.padEnd(18)} : ${count}`);
    }
  }

  if (totalDropped > 0) {
    console.log('\nDropped by reason:');
    for (const [reason, count] of Object.entries(totalDropReasons)) {
      console.log(`  ${reason.padEnd(20)}: ${count}`);
    }
  }

  if (totalFlagCount > 0) {
    console.log(`\nNo category mapping (→ 00. DO PRZYPISANIA): ${totalFlagCount}`);
  }

  if (totalUnknownNums.size > 0) {
    console.log(`\nDictionary numbers missing from tree (${totalUnknownNums.size}):`);
    for (const n of [...totalUnknownNums].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      console.log(`  ${n}`);
    }
  }

  if (blReadCalls > 0) {
    console.log(`\nBaseLinker read calls made: ${blReadCalls}`);
  }

  if (!hydraWarehouseId) {
    console.log('\n⚠ Hydra own stock NOT checked (BASELINKER_WAREHOUSE_HYDRA not set).');
    console.log('  Mixed-stock model activates once the variable is configured.');
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));

  // HA-2.39: price-shared [--dry-run [--out=<dir>]] — no supplier, no feed
  if (positional[0] === 'price-shared') {
    const outFlag = flags.find((f) => f.startsWith('--out='));
    const dry = flags.includes('--dry-run');
    if (positional.length > 1 || flags.some((f) => f !== '--dry-run' && !f.startsWith('--out=')) || (outFlag && (!dry || outFlag === '--out='))) {
      console.error('[error] usage: npx tsx scripts/xml-to-baselinker.ts price-shared [--dry-run [--out=<dir>]]');
      process.exit(1);
    }
    await runPriceShared(dry, outFlag ? outFlag.slice('--out='.length) : null);
    return;
  }

  const isDryRun = flags.includes('--dry-run');
  const limitFlag = flags.find((f) => f.startsWith('--limit='));
  const limit = limitFlag ? parseInt(limitFlag.split('=')[1], 10) : null;

  // --zero-preview (HA-2.38): <supplier> sync --zero-preview — the records the next sync would set to 0
  const zeroPreview = flags.includes('--zero-preview');
  if (zeroPreview && (isDryRun || limitFlag || positional[1] !== 'sync')) {
    console.error('[error] --zero-preview works only as: <kolba|sharg|spechurt> sync --zero-preview (no --dry-run, no --limit)');
    process.exit(1);
  }

  // --only-bl-id=<id> (HA-2.22): one BL product — import of one supplier, or its dry-run
  const onlyFlag = flags.find((f) => f.startsWith('--only-bl-id='));
  let onlyBlId: number | null = null;
  if (onlyFlag) {
    const raw = onlyFlag.slice('--only-bl-id='.length);
    if (!/^\d+$/.test(raw)) {
      console.error('[error] --only-bl-id=<BL product ID> — a number, e.g. --only-bl-id=123456789');
      process.exit(1);
    }
    if (limitFlag) {
      console.error('[error] --only-bl-id cannot be combined with --limit');
      process.exit(1);
    }
    const supplierArg = positional[0];
    const modeArg = positional[1] ?? 'import';
    if (!supplierArg || !CONNECTOR_NAMES.includes(supplierArg as ConnectorName) || (!isDryRun && modeArg !== 'import')) {
      console.error('[error] --only-bl-id works only with the import of one supplier: <kolba|sharg|spechurt> import --only-bl-id=<id> (or the same with --dry-run)');
      process.exit(1);
    }
    onlyBlId = Number(raw);
  }

  const fromFileFlag = flags.find((f) => f.startsWith('--from-file='));
  if (fromFileFlag && !isDryRun) {
    console.error('[error] --from-file is only valid together with --dry-run');
    process.exit(1);
  }
  let fromFile: { connector: ConnectorName; path: string } | null = null;
  if (fromFileFlag) {
    const raw = fromFileFlag.slice('--from-file='.length);
    const sepIdx = raw.indexOf(':');
    const connectorRaw = sepIdx >= 0 ? raw.slice(0, sepIdx) : '';
    const filePath = sepIdx >= 0 ? raw.slice(sepIdx + 1) : '';
    if (!connectorRaw || !CONNECTOR_NAMES.includes(connectorRaw as ConnectorName)) {
      console.error(`[error] --from-file=<connector>:<path> — unknown connector "${connectorRaw}" (expected: ${CONNECTOR_NAMES.join('|')})`);
      process.exit(1);
    }
    if (!filePath || !fs.existsSync(filePath)) {
      console.error(`[error] --from-file: file not found: "${filePath}"`);
      process.exit(1);
    }
    fromFile = { connector: connectorRaw as ConnectorName, path: filePath };
  }

  // --sections=1,2 — dry-run only: print every permit-table row of those top-level
  // Hydra sections (no 40-row cap). Read-only; nothing else changes.
  const sectionsFlag = flags.find((f) => f.startsWith('--sections='));
  if (sectionsFlag && !isDryRun) {
    console.error('[error] --sections is only valid together with --dry-run');
    process.exit(1);
  }
  let sections: Set<string> | null = null;
  if (sectionsFlag) {
    const parts = sectionsFlag.slice('--sections='.length).split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0 || parts.some((s) => !/^\d{1,2}$/.test(s))) {
      console.error('[error] --sections=<n,n,…> — top-level Hydra section numbers, e.g. --sections=1,2');
      process.exit(1);
    }
    sections = new Set(parts.map(normNum));
  }

  if (isDryRun) {
    const connectorArg = positional[0] as ConnectorName | undefined;
    const connectors: readonly ConnectorName[] =
      connectorArg && CONNECTOR_NAMES.includes(connectorArg)
        ? [connectorArg]
        : CONNECTOR_NAMES;

    console.log(`\nXML → BaseLinker (dry-run)`);
    console.log(`  connectors: ${connectors.join(', ')}`);
    if (limit !== null) console.log(`  limit     : ${limit} products per supplier`);
    if (fromFile) console.log(`  from-file : ${fromFile.connector} ← ${fromFile.path}`);
    if (sections) console.log(`  sections  : ${[...sections].join(',')} (every permit-table row, no cap)`);
    if (onlyBlId !== null) console.log(`  only BL id: ${onlyBlId}`);
    await runDryRun(connectors, limit, fromFile, sections, onlyBlId);
    return;
  }

  const connectorName = positional[0] as ConnectorName | undefined;
  const mode = positional[1] ?? 'import';

  if (!connectorName || !CONNECTOR_NAMES.includes(connectorName) || !['import', 'sync'].includes(mode)) {
    console.error('Usage:');
    console.error('  npx tsx scripts/xml-to-baselinker.ts <kolba|sharg|spechurt> [import|sync] [--limit=N]');
    console.error('  npx tsx scripts/xml-to-baselinker.ts <connector> import --only-bl-id=<id>   (one BL product; also with --dry-run)');
    console.error('  npx tsx scripts/xml-to-baselinker.ts [<connector>] --dry-run [--limit=N] [--from-file=<connector>:<path>] [--sections=1,2]');
    console.error('  npx tsx scripts/xml-to-baselinker.ts <connector> sync --zero-preview   (records the next sync sets to stock 0; read-only)');
    console.error('  npx tsx scripts/xml-to-baselinker.ts price-shared [--dry-run [--out=<dir>]]   (selling price of shared records, BL data only)');
    console.error('');
    console.error('  import   (default) — full upsert into BL catalogue (slow, run rarely)');
    console.error('  sync               — stock + price refresh only (batched, run often)');
    console.error('  --dry-run          — preview admitted/dropped counts, no BL writes');
    console.error('  --limit=N          — limit to N products per supplier');
    console.error('  --from-file=<connector>:<path> — read that connector\'s feed from disk instead of fetching (--dry-run only)');
    console.error('  --sections=1,2     — print every permit-table row of those Hydra sections, no 40-row cap (--dry-run only)');
    process.exit(1);
  }

  if (!process.env.BASELINKER_TOKEN) {
    console.error('[error] BASELINKER_TOKEN must be set');
    process.exit(1);
  }

  const env = loadWriteEnv(connectorName);

  console.log(`\nXML → BaseLinker (${mode})`);
  console.log(`  connector : ${connectorName}`);
  console.log(`  inventory : ${env.inventoryId}`);
  console.log(`  warehouse : ${env.warehouse} (${WAREHOUSE_ENV[connectorName]})`);
  console.log(`  price grp : ${env.priceGroup} (sale) / ${env.priceGroupPurchase ?? '—'} (purchase)`);
  console.log(`  markup    : +${env.markupPct}% on purchase price (env; the product's „Marża %” field wins when set)`);
  console.log(`  margin fld: ${loadMarginKey() ?? '— (not set)'}`);
  if (limit !== null) console.log(`  limit     : ${limit} in-stock products`);
  if (onlyBlId !== null) console.log(`  only BL id: ${onlyBlId}`);

  if (zeroPreview) { await runZeroPreview(connectorName, env); return; } // read-only, no HA_ALLOW_PROD
  if (mode === 'import') await runImport(connectorName, env, limit, onlyBlId);
  else await runSync(connectorName, env, limit);
}

main().catch((err) => {
  console.error('\n[fatal]', err instanceof Error ? err.message : err);
  process.exit(1);
});
