/**
 * HA-3.03 — candidates for variant groups among separate products, as a CSV to review. Read-only.
 *
 * Loads exactly what audit section E loads (scripts/audit-import.ts loadAuditContext: the BL
 * catalogue through src/lib/baselinker/readonly.ts, today's feeds for the producer, the feed →
 * record mapping; tj D1 A) and groups with the same function
 * (xml-integration/import-audit.ts ungroupedVariantCandidates): records whose „Grupa wariantów”
 * is filled are set aside and counted. So for the same day and the same --suppliers the group,
 * record and already-grouped counts equal those of audit section E.
 *
 * Output: <out>/kandydaci_grup_wariantow.csv — one row per record, columns
 * grupa, parametr, wartosc, bl_id, sku, nazwa, kategoria, permit, odbior_osobisty, age_18,
 * mieszana, slug_grupy, etykieta_wariantu, zatwierdz (empty — tj / the client write `tak`).
 * The approved file goes to scripts/variant-groups-write.ts.
 *
 * Usage (same feed options as the audit):
 *   npx tsx scripts/variant-candidates.ts --out <dir> [--from-file=<connector>:<path>]… [--suppliers=kolba,sharg,spechurt]
 */

import * as fs from 'fs';
import * as path from 'path';
import { blCalls, loadAuditContext, loadConfig, parseArgs, variantCandidateItems } from './audit-import';
import { redactSecrets, toCsv, ungroupedVariantCandidates } from '../xml-integration/import-audit';
import { CANDIDATE_HEADERS, assignSlugs, candidateRows, groupMix, type CandidateItem } from '../xml-integration/variant-candidates';

const CSV_NAME = 'kandydaci_grup_wariantow.csv';

function log(m: string): void {
  console.log(redactSecrets(m));
}

function fail(m: string): never {
  console.error(`[error] ${redactSecrets(m)}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  for (const a of argv) {
    if (a === '--categories' || a.startsWith('--compare-map') || a.startsWith('--example')) fail(`${a} is an audit option, not used here`);
  }
  const args = parseArgs(argv);
  const cfg = loadConfig();
  if (!cfg.sizeKeys) {
    fail('BASELINKER_EXTRA_FIELD_VARIANT_GROUP / _LABEL must be set — without them records already in a group cannot be set aside');
  }
  log(`Variant group candidates (HA-3.03) — read-only${cfg.mock ? ' [BASELINKER_MOCK=true]' : ''}; suppliers: ${args.suppliers.join(',')}`);

  const ctx = await loadAuditContext(args, cfg);
  const items: CandidateItem[] = variantCandidateItems(ctx).map((it) => {
    const cat = ctx.bl.categories.get(it.r.categoryId)?.name ?? '';
    return { ...it, sku: it.r.sku, tags: it.r.tags, category: `${it.hydraNum ?? '00'}${cat ? ` ${cat}` : ''}` };
  });
  const { groups, alreadyGrouped } = ungroupedVariantCandidates(items);
  const taken = new Set([...ctx.bl.records.values()].map((r) => r.variantGroup).filter(Boolean));
  const slugs = assignSlugs(groups.map((g) => g.key), taken);
  const rows = candidateRows(groups, slugs);
  const mixed = groups.filter((g) => groupMix(g.items).mixed).length;
  const failedFeeds = args.suppliers.filter((s) => !ctx.feeds.get(s)?.ok);

  fs.mkdirSync(args.out, { recursive: true, mode: 0o700 });
  const file = path.join(args.out, CSV_NAME);
  fs.writeFileSync(file, redactSecrets(toCsv(CANDIDATE_HEADERS, rows)), { mode: 0o600 });
  const leaks = (fs.readFileSync(file, 'utf8').match(/\b(key|token|client)=(?!<hidden>)|https?:\/\//gi) ?? []).length;

  log('\n── Summary (compare with audit section E of the same day) ──');
  // same number format as the audit report (pl-PL), so the two summaries compare character by character
  const fmt = (n: number) => n.toLocaleString('pl-PL');
  log(`Grup: ${fmt(groups.length)} (rekordów: ${fmt(groups.reduce((a, g) => a + g.items.length, 0))}); mieszane (pozwolenie / odbiór / 18+): ${fmt(mixed)}`);
  log(`już zgrupowane: ${fmt(alreadyGrouped.records)} rekordów / ${fmt(alreadyGrouped.groups)} grup (pominięte)`);
  if (failedFeeds.length) log(`[warn] feeds not loaded: ${failedFeeds.join(', ')} — producers of their records fall back to BL; counts are comparable only with an audit missing the same feeds`);
  log(`\nWritten ${file} (${rows.length} rows)`);
  log(`BL methods called: ${Object.entries(blCalls).map(([m, c]) => `${m} ×${c}`).join(', ')}`);
  log(`credential/URL patterns in output: ${leaks}`);
  if (leaks > 0) fail('output contains credential-like text — delete the file and report this');
}

main().catch((err) => {
  console.error('\n[fatal]', redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
