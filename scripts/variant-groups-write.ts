/**
 * HA-3.03 — writes „Grupa wariantów” / „Wariant” for the approved rows of the candidate CSV
 * (scripts/variant-candidates.ts output, `zatwierdz` = `tak`).
 *
 *   --dry-run  reads BL (readonly.ts), validates, prints the change table and the rejections.
 *              Writes nothing.
 *   --write    the same, then for every accepted record ONE addInventoryProduct call whose payload
 *              is writePayload(): inventory_id + product_id + the two extra fields — nothing else.
 *              Requires HA_ALLOW_PROD=1 (assertExternalProd) before anything is read or written.
 *              After the writes the records are read back and checked.
 *
 * Validation (xml-integration/variant-candidates.ts planWrites), against BL as it is now:
 * the record exists, both fields are empty (a value in the panel is never overwritten), the group
 * has ≥ 2 records, it does not mix permit / pickup-only / 18+, its slug is `g-…` and not used by
 * records outside the group, labels are filled and distinct. Any failure rejects the whole group.
 *
 * On the agent-guard hook list: Claude Code never runs it, not even --dry-run. tj runs it on the
 * import server (docs/ops/serwer-importu.md, „Warianty z osobnych produktów (HA-3.03)”).
 *
 * Usage:
 *   npx tsx scripts/variant-groups-write.ts --csv=<approved.csv> --dry-run [--group=<slug>]…
 *   HA_ALLOW_PROD=1 npx tsx scripts/variant-groups-write.ts --csv=<approved.csv> --write [--group=<slug>]…
 */

import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

const mockFlagFromShell = process.env.BASELINKER_MOCK;
dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), override: true, quiet: true });
if (mockFlagFromShell !== undefined) process.env.BASELINKER_MOCK = mockFlagFromShell;

import { blCall } from '../src/lib/baselinker/client';
import { getInventories } from '../src/lib/baselinker/readonly';
import { redactSecrets } from '../xml-integration/import-audit';
import { loadSizeFieldConfig } from '../xml-integration/size-records';
import { approvedRows, planWrites, writePayload, type LiveRecord, type PlannedWrite } from '../xml-integration/variant-candidates';
import { assertExternalProd } from './lib/prodGuard';
import { hydraNumById, loadVariantRecords, slugOwners } from './lib/variantRecords';

const USAGE = `Usage:
  npx tsx scripts/variant-groups-write.ts --csv=<approved.csv> --dry-run [--group=<slug>]…
  HA_ALLOW_PROD=1 npx tsx scripts/variant-groups-write.ts --csv=<approved.csv> --write [--group=<slug>]…`;
const RATE_LIMIT_MS = 700;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function log(m: string): void {
  console.log(redactSecrets(m));
}

function fail(m: string): never {
  console.error(`[error] ${redactSecrets(m)}`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  let csv: string | null = null;
  let mode: 'dry-run' | 'write' | null = null;
  const groups: string[] = [];
  for (const a of argv) {
    if (a.startsWith('--csv=')) csv = a.slice(6);
    else if (a === '--dry-run' || a === '--write') {
      if (mode) fail(`give either --dry-run or --write, not both\n${USAGE}`);
      mode = a === '--write' ? 'write' : 'dry-run';
    } else if (a.startsWith('--group=')) groups.push(a.slice(8).trim());
    else fail(`unknown argument ${a}\n${USAGE}`);
  }
  if (!csv || !mode) fail(USAGE);
  return { csv: path.resolve(csv), mode, groups };
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  // The write unlock is checked before anything else happens
  if (args.mode === 'write') assertExternalProd('BaseLinker (pola „Grupa wariantów” / „Wariant”, HA-3.03)');

  const inventoryId = parseInt(process.env.BASELINKER_INVENTORY_ID ?? '', 10);
  if (isNaN(inventoryId)) fail('BASELINKER_INVENTORY_ID must be set (the import catalogue, 119068 on the server)');
  const sizes = loadSizeFieldConfig(process.env);
  if (sizes.kind !== 'on') fail(sizes.kind === 'invalid' ? sizes.message : 'BASELINKER_EXTRA_FIELD_VARIANT_GROUP / _LABEL must be set — the fields to write');
  const keys = sizes.keys;
  if (!fs.existsSync(args.csv)) fail(`no such file: ${args.csv}`);

  let rows = approvedRows(fs.readFileSync(args.csv, 'utf8'));
  if (args.groups.length) rows = rows.filter((r) => args.groups.includes(r.slug));
  const mock = process.env.BASELINKER_MOCK === 'true';
  log(`Variant groups (HA-3.03) — ${args.mode}${mock ? ' [BASELINKER_MOCK=true]' : ''}; catalogue ${inventoryId}; fields ${keys.group} / ${keys.label}`);
  log(`  approved rows (zatwierdz = tak)${args.groups.length ? ` in ${args.groups.length} chosen group(s)` : ''}: ${rows.length}`);
  if (rows.length === 0) {
    log('Nothing approved — nothing to do.');
    return;
  }

  const inventories = await getInventories();
  if (!inventories.some((i) => Number(i.inventory_id) === inventoryId)) fail(`catalogue ${inventoryId} is not on the account`);

  log('\nBaseLinker (read-only) — whole catalogue, for the field check and slug use:');
  const records = await loadVariantRecords(inventoryId, keys, log);
  const hydra = hydraNumById();
  const live = new Map<number, LiveRecord>();
  for (const r of records.values()) {
    live.set(r.id, { tags: r.tags, hydraNum: hydra.get(r.categoryId) ?? null, variantGroup: r.variantGroup, variantLabel: r.variantLabel });
  }
  const plan = planWrites(rows, live, slugOwners(records.values()));

  log(`\n── Change table: ${plan.writes.length} records in ${plan.groupsAccepted} groups ──`);
  log(`${pad('grupa (slug)', 48)} ${pad('bl_id', 10)} ${pad('Wariant', 16)} nazwa`);
  for (const w of plan.writes) {
    const r = records.get(w.blId)!;
    log(`${pad(w.slug, 48)} ${pad(String(w.blId), 10)} ${pad(w.label, 16)} ${r.name.slice(0, 70)}`);
  }
  log(`  each: ${keys.group} '' → slug, ${keys.label} '' → Wariant; no other field of the record is sent`);

  log(`\n── Rejected: ${plan.groupsRejected} groups ──`);
  for (const x of plan.rejected) {
    log(`${pad(x.slug, 48)} ${pad(x.blId === null ? '(grupa)' : String(x.blId), 10)} ${x.line ? `CSV l.${x.line}: ` : ''}${x.reason}`);
  }

  log(`\nSummary: approved rows ${rows.length}; to write ${plan.writes.length} records / ${plan.groupsAccepted} groups; rejected ${plan.groupsRejected} groups`);
  if (args.mode === 'dry-run') {
    log('DRY-RUN — nothing written. Write: HA_ALLOW_PROD=1 npx tsx scripts/variant-groups-write.ts --csv=<same file> --write');
    return;
  }

  // ── write, group by group; stop at the first error ──
  const done: PlannedWrite[] = [];
  try {
    for (const w of plan.writes) {
      await blCall('addInventoryProduct', writePayload(inventoryId, keys, w));
      done.push(w);
      await sleep(RATE_LIMIT_MS);
    }
  } catch (err) {
    log(`\n[error] write stopped after ${done.length} of ${plan.writes.length}: ${err instanceof Error ? err.message : String(err)}`);
    log(`  written: ${done.map((w) => `${w.blId}→${w.slug}`).join(', ') || 'none'} — a group written only in part must be completed by hand in the BL panel (a re-run rejects it: its written records are now filled); run --dry-run again for the rest`);
    process.exitCode = 1;
  }

  // ── read back what was written ──
  if (done.length) {
    const back = await loadVariantRecords(inventoryId, keys, () => {}, done.map((w) => w.blId));
    const bad = done.filter((w) => back.get(w.blId)?.variantGroup !== w.slug || back.get(w.blId)?.variantLabel !== w.label);
    log(`\nRead back: ${done.length - bad.length}/${done.length} records carry the written fields`);
    for (const w of bad) log(`  MISMATCH ${w.blId}: expected „${w.slug}” / „${w.label}”, BL has „${back.get(w.blId)?.variantGroup ?? '?'}” / „${back.get(w.blId)?.variantLabel ?? '?'}”`);
    if (bad.length) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\n[fatal]', redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
