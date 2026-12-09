/* eslint-disable @typescript-eslint/no-explicit-any */
// Golden import payloads from origin/main code (HA-3.02). Replicates runImport's per-product lines verbatim.
import * as fs from 'fs';
import { createHash } from 'crypto';
// canonical JSON: keys sorted at every level, so only content counts
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(canon(v))).digest('hex');
// Run from the repo root ON origin/main code only: npx tsx xml-integration/__tests__/fixtures/gen-main-payloads.ts <out.json>
const R = `${process.cwd()}/xml-integration`;
async function main() {
  const { connectors } = await import(`${R}/connectors/index.ts`);
  const { toBLProduct } = await import(`${R}/bl-write.ts`);
  const { recordIdentity, eanForUpsert } = await import(`${R}/bl-match-key.ts`);
  const { computeImportTags, mergeImportTags } = await import(`${R}/import-tags.ts`);
  const { chooseMargin } = await import(`${R}/margin.ts`);
  const { MULTI_SIZE_XML } = await import(`${R}/__tests__/fixtures/size-feeds.ts`);
  // 60 000-byte head cuts: cut at the last complete item, close the root (as bl-match-key.test.ts)
  const repaired = (file: string, item: string, close: string) => {
    const x = fs.readFileSync(`${R}/samples/${file}`, 'utf8');
    return x.includes(close) ? x : x.slice(0, x.lastIndexOf(item) + item.length) + close;
  };
  const feeds: Record<string, string> = {
    kolba: repaired('kolba_sample.xml', '</produkt>', '</produkty>'),
    sharg: repaired('sharg_full_sample.xml', '</product>', '</products></offer>'),
    spechurt: repaired('spechurt_sample.xml', '</produkt>', '</produkty>'),
  };
  const out: Record<string, unknown> = { _generated: 'origin/main 85cd8a6 — sha256 of the canonical JSON of runImport\'s per-product toBLProduct result (HA-3.02 golden)' };
  const envs = {
    plain: { inventoryId: 119068, priceGroup: 1, priceGroupPurchase: 2, warehouse: 'bl_9', markupPct: 30 },
    groups: { inventoryId: 119068, priceGroup: 1, priceGroupPurchase: 2, warehouse: 'bl_9', markupPct: 30, purchaseGroups: { kolba: 11, sharg: 12, spechurt: 13 } },
  };
  const r = { status: 'auto', hydraNum: '13.1', categoryId: 555 };
  const existings = (s: string) => ({
    none: undefined,
    own: { tags: ['approved', 'permit_off', 'review', 'price_review'], sku: `${s.toUpperCase()}-1`, ean: '', weight: 0.5, features: { Kolor: 'czarny' }, prices: { '1': 10, '12': 4 }, marginRaw: '45' },
    foreign: { tags: ['approved', 'x'], sku: 'KOLBA-999', ean: '5905247629906', weight: 0, features: { 'SKU Kolba': '999' }, prices: { '1': 10, '11': 3 }, marginRaw: undefined },
  });
  const all: Array<[string, string, unknown[]]> = [
    ...Object.entries(feeds).map(([s, x]) => [s, s, connectors[s].parse(x)] as [string, string, unknown[]]),
    ['sharg', 'sharg-multi', connectors.sharg.parse(MULTI_SIZE_XML.sharg)],
    ['spechurt', 'spechurt-multi', connectors.spechurt.parse(MULTI_SIZE_XML.spechurt)],
  ];
  for (const [s, label, products] of all) {
    for (const p of products as any[]) {
      for (const [en, env] of Object.entries(envs)) {
        for (const [xn, existing] of Object.entries(existings(s)) as any) {
          const tags = mergeImportTags(existing?.tags ?? [], computeImportTags(r));
          const identity = { ...recordIdentity(s, p.connector_sku, p.features, existing), ean: eanForUpsert(p.ean, existing?.ean), weight: existing?.weight };
          const margin = chooseMargin(existing?.marginRaw, env.markupPct);
          const res = toBLProduct(p, env, r.categoryId, tags, identity, margin, { supplier: s, currentPrices: existing?.prices ?? {} });
          out[`${label}|${p.connector_product_id}|${en}|${xn}`] = sha(res);
        }
      }
    }
  }
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1) + '\n');
  console.log(Object.keys(out).length - 1, 'payloads');
}
main();
