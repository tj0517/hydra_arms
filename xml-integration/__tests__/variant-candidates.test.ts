/**
 * Unit tests for HA-3.03 — variant group candidates from separate products:
 *   the shared filter (ungroupedVariantCandidates, audit section E and scripts/variant-candidates.ts),
 *   slug and label, CSV round-trip, write validation (planWrites) and the write payload.
 * Plus static checks: both scripts take the grouping from import-audit.ts; the write script reads
 * BL only through readonly.ts and is guarded by assertExternalProd.
 *
 * Runner: npx tsx --test xml-integration/__tests__/variant-candidates.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { toCsv, ungroupedVariantCandidates, variantGroupCandidates, type VariantItem } from '../import-audit';
import {
  CANDIDATE_HEADERS,
  SLUG_MAX,
  approvedRows,
  assignSlugs,
  candidateRows,
  groupMix,
  isCandidateSlug,
  planWrites,
  variantLabel,
  writePayload,
  type ApprovedRow,
  type CandidateItem,
  type LiveRecord,
} from '../variant-candidates';
import { sizeGroup } from '../size-records';

const ROOT = path.resolve(__dirname, '../..');
const KEYS = { group: 'extra_field_33140', label: 'extra_field_33141' };

function cItem(ref: string, name: string, o: Partial<CandidateItem> = {}): CandidateItem {
  return {
    ref, name, supplier: 'kolba', brand: 'JSB', ean: '', hydraNum: '04.01', permit: false, pickup: false,
    variantGroup: '', sku: `KOLBA-${ref}`, tags: [], category: '04.01 Śruty', ...o,
  };
}

const CATALOGUE: CandidateItem[] = [
  cItem('1', 'Śrut Diabolo JSB Exact 4,5 mm 500 szt.'),
  cItem('2', 'Śrut Diabolo JSB Exact 5,5 mm 500 szt.'),
  cItem('3', 'Śrut Diabolo JSB Exact 6,35 mm 500 szt.'),
  // already in a group by hand — would otherwise join the group above
  cItem('4', 'Śrut Diabolo JSB Exact 5,0 mm 500 szt.', { variantGroup: 'reczna-grupa' }),
  // HA-3.02 size records: their own group, would otherwise form a „rozmiar” candidate
  cItem('10', 'Spodnie Helikon SFU — M', { brand: 'Helikon', supplier: 'sharg', variantGroup: sizeGroup('sharg', '777') }),
  cItem('11', 'Spodnie Helikon SFU — L', { brand: 'Helikon', supplier: 'sharg', variantGroup: sizeGroup('sharg', '777') }),
  cItem('20', 'Luneta Hawke Vantage 3-9x40', { brand: 'Hawke', hydraNum: '06.01' }),
  cItem('21', 'Luneta Hawke Vantage 4-12x40', { brand: 'Hawke', hydraNum: '06.01' }),
];

// ── shared grouping and filter ───────────────────────────────────────────────

test('ungroupedVariantCandidates: audit-shaped and script-shaped items give the same groups and the same skipped count', () => {
  // audit section E builds VariantItem & { r, variantGroup }; the script builds CandidateItem
  const auditItems: Array<VariantItem & { r: { id: number }; variantGroup: string }> = CATALOGUE.map((c) => ({
    ref: c.ref, supplier: c.supplier, brand: c.brand, name: c.name, ean: c.ean, hydraNum: c.hydraNum,
    permit: c.permit, pickup: c.pickup, variantGroup: c.variantGroup, r: { id: Number(c.ref) },
  }));
  const audit = ungroupedVariantCandidates(auditItems);
  const script = ungroupedVariantCandidates(CATALOGUE);
  const shape = (gs: Array<{ key: string; kind: string; items: Array<{ ref: string }> }>) => gs.map((g) => [g.key, g.kind, g.items.map((i) => i.ref)]);
  assert.deepEqual(shape(audit.groups), shape(script.groups));
  assert.deepEqual(audit.alreadyGrouped, script.alreadyGrouped);
  assert.deepEqual(script.alreadyGrouped, { records: 3, groups: 2 });
  assert.equal(script.groups.length, 2);
  // the CSV has one row per record of those groups, nothing more
  const rows = candidateRows(script.groups, assignSlugs(script.groups.map((g) => g.key), new Set()));
  assert.equal(rows.length, script.groups.reduce((a, g) => a + g.items.length, 0));
});

test('RED PROOF: a record with „Grupa wariantów” filled is never a candidate (and is counted as already grouped)', () => {
  const { groups, alreadyGrouped } = ungroupedVariantCandidates(CATALOGUE);
  const refs = new Set(groups.flatMap((g) => g.items.map((i) => i.ref)));
  for (const r of ['4', '10', '11']) assert.ok(!refs.has(r), `record ${r} has a group and must not be a candidate`);
  assert.equal(alreadyGrouped.records, 3);
  // without the filter the same catalogue does put them into candidates — the test above is not vacuous
  const unfiltered = new Set(variantGroupCandidates(CATALOGUE).flatMap((g) => g.items.map((i) => i.ref)));
  assert.ok(unfiltered.has('4') && unfiltered.has('10'), 'fixture must contain records the filter removes');
});

test('audit section E and the candidate script both take the grouping and the filter from import-audit.ts', () => {
  for (const f of ['scripts/audit-import.ts', 'scripts/variant-candidates.ts']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(src, /ungroupedVariantCandidates/, `${f} must use ungroupedVariantCandidates`);
    assert.match(src, /from '\.\.\/xml-integration\/import-audit'/, `${f} must import from import-audit.ts`);
    assert.doesNotMatch(src.replace(/import[\s\S]*?from '[^']+';/g, ''), /function (variantGroupCandidates|extractVariantAttrs|isAlreadyGrouped)\b/, `${f} must not define its own copy`);
  }
});

// ── slug and label ───────────────────────────────────────────────────────────

test('assignSlugs: g- prefix, deterministic, never a HA-3.02 size slug, unique even against existing values', () => {
  const keys = ['jsb|diabolo exact srut szt', 'hawke|luneta vantage'];
  const a = assignSlugs(keys, new Set());
  const b = assignSlugs([...keys].reverse(), new Set());
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort(), 'order of input does not matter');
  assert.equal(a.get('hawke|luneta vantage'), 'g-hawke-luneta-vantage');
  for (const s of a.values()) {
    assert.ok(isCandidateSlug(s), s);
    assert.doesNotMatch(s, /^(kolba|sharg|spechurt)-/);
  }
  // already used in BL → hashed variant, still g-…
  const taken = assignSlugs(['hawke|luneta vantage'], new Set(['g-hawke-luneta-vantage'])).get('hawke|luneta vantage')!;
  assert.match(taken, /^g-hawke-luneta-vantage-[0-9a-f]{6}$/);
  // two keys that slugify to the same text get different slugs
  const clash = assignSlugs(['a b|c d', 'a|b c d'], new Set());
  assert.equal(new Set(clash.values()).size, 2);
  // long names are cut to SLUG_MAX with a hash
  const long = assignSlugs([`x|${'bardzo dluga nazwa '.repeat(10)}`], new Set()).values().next().value!;
  assert.ok(long.length <= SLUG_MAX && isCandidateSlug(long), long);
});

test('variantLabel: readable parameter values', () => {
  assert.equal(variantLabel('kaliber', '4.5mm'), '4,5 mm');
  assert.equal(variantLabel('powiększenie', '3-9x40'), '3-9x40');
  assert.equal(variantLabel('rozmiar', 'xl'), 'XL');
  assert.equal(variantLabel('kaliber', '22 lr'), '22 LR');
  assert.equal(variantLabel('kaliber', '9x19'), '9x19');
  assert.equal(variantLabel('średnica/wymiar', '30mm'), '30 mm');
  assert.equal(variantLabel('średnica/wymiar', 'fi 25'), 'fi 25');
});

test('candidateRows: columns, mixed groups first, mieszana covers permit / pickup / 18+', () => {
  const items = [
    cItem('30', 'Kusza Ek Cobra 50 lbs rozmiar M', { brand: 'Ek', tags: ['age_18'] }),
    cItem('31', 'Kusza Ek Cobra 50 lbs rozmiar L', { brand: 'Ek', tags: [] }),
    ...CATALOGUE,
  ];
  const { groups } = ungroupedVariantCandidates(items);
  const rows = candidateRows(groups, assignSlugs(groups.map((g) => g.key), new Set()));
  const at = (r: string[], h: (typeof CANDIDATE_HEADERS)[number]) => r[CANDIDATE_HEADERS.indexOf(h)];
  assert.equal(at(rows[0], 'bl_id'), '30', 'the mixed (18+) group comes first');
  assert.equal(at(rows[0], 'age_18'), 'tak');
  assert.equal(at(rows[0], 'odbior_osobisty'), 'tak');
  assert.equal(at(rows[0], 'mieszana'), 'tak');
  assert.equal(at(rows[0], 'etykieta_wariantu'), 'M');
  const shot = rows.find((r) => at(r, 'bl_id') === '1')!;
  assert.equal(at(shot, 'mieszana'), 'nie');
  assert.equal(at(shot, 'wartosc'), '4.5mm');
  assert.equal(at(shot, 'etykieta_wariantu'), '4,5 mm');
  assert.match(at(shot, 'slug_grupy'), /^g-jsb-/);
  assert.equal(at(shot, 'zatwierdz'), '');
  assert.equal(rows[0].length, CANDIDATE_HEADERS.length);
});

test('groupMix: 18+ alone (same pickup) still counts as mixed', () => {
  // both pickup-only (section 01), one with age_18 — pickup equal, 18+ differs
  const m = groupMix([{ tags: ['age_18'], hydraNum: '01.02' }, { tags: [], hydraNum: '01.02' }]);
  assert.deepEqual(m, { permit: false, pickup: false, age18: true, mixed: true });
});

// ── CSV round-trip ───────────────────────────────────────────────────────────

test('approvedRows: reads back the CSV toCsv writes, only zatwierdz = tak (any case), quoted labels intact', () => {
  const { groups } = ungroupedVariantCandidates(CATALOGUE);
  const rows = candidateRows(groups, assignSlugs(groups.map((g) => g.key), new Set()));
  const iOk = CANDIDATE_HEADERS.indexOf('zatwierdz');
  rows.forEach((r, n) => { r[iOk] = n === 0 ? 'nie' : n === 1 ? ' TAK ' : 'tak'; });
  const back = approvedRows(toCsv(CANDIDATE_HEADERS, rows));
  assert.equal(back.length, rows.length - 1);
  const shot = back.find((r) => r.blId === 2)!;
  assert.equal(shot.label, '5,5 mm', 'a label with a comma survives quoting');
  assert.throws(() => approvedRows('bl_id,zatwierdz\n1,tak\n'), /no column "slug_grupy"/);
});

test('approvedRows: a semicolon CSV (Excel, Polish locale) with CRLF and a BOM reads the same', () => {
  const csv = '\uFEFFgrupa;bl_id;nazwa;slug_grupy;etykieta_wariantu;zatwierdz\r\n1;5;"Śrut; JSB";g-jsb-exact;4,5 mm;tak\r\n1;6;x;g-jsb-exact;5,5 mm;\r\n';
  assert.deepEqual(approvedRows(csv), [{ line: 2, blId: 5, rawId: '5', slug: 'g-jsb-exact', label: '4,5 mm' }]);
});

// ── write validation ─────────────────────────────────────────────────────────

const rec = (o: Partial<LiveRecord> = {}): LiveRecord => ({ tags: [], hydraNum: '04.01', variantGroup: '', variantLabel: '', ...o });
const row = (blId: number, slug: string, label: string, line = blId + 1): ApprovedRow => ({ line, blId, rawId: String(blId), slug, label });

test('planWrites: a clean group of 2+ records is written, both fields, nothing else', () => {
  const live = new Map([[1, rec()], [2, rec()]]);
  const plan = planWrites([row(1, 'g-jsb-exact', '4,5 mm'), row(2, 'g-jsb-exact', '5,5 mm')], live, new Map());
  assert.deepEqual(plan.rejected, []);
  assert.deepEqual(plan.writes, [{ slug: 'g-jsb-exact', blId: 1, label: '4,5 mm' }, { slug: 'g-jsb-exact', blId: 2, label: '5,5 mm' }]);
  assert.equal(plan.groupsAccepted, 1);
});

test('planWrites: non-empty field, 1-record group, mixed group, missing bl_id — each rejected with a reason', () => {
  const live = new Map([
    [1, rec()], [2, rec({ variantGroup: 'reczna' })], // filled field
    [3, rec()], // alone
    [5, rec({ tags: ['permit'] })], [6, rec()], // mixed permit
    [7, rec()], // 8 does not exist
  ]);
  const plan = planWrites([
    row(1, 'g-filled', 'A'), row(2, 'g-filled', 'B'),
    row(3, 'g-alone', 'A'),
    row(5, 'g-mixed', 'A'), row(6, 'g-mixed', 'B'),
    row(7, 'g-missing', 'A'), row(8, 'g-missing', 'B'),
  ], live, new Map());
  assert.deepEqual(plan.writes, [], 'nothing of these groups is written');
  assert.equal(plan.groupsRejected, 4);
  const reasons = (slug: string) => plan.rejected.filter((r) => r.slug === slug).map((r) => r.reason).join(' | ');
  assert.match(reasons('g-filled'), /pola już wypełnione/);
  assert.match(reasons('g-alone'), /co najmniej 2/);
  assert.match(reasons('g-mixed'), /grupa mieszana \(pozwolenie/);
  assert.match(reasons('g-missing'), /rekord nie istnieje/);
});

test('RED PROOF: a group mixing permit with a non-permit record is not written, even with zatwierdz = tak', () => {
  // same pickup status (both section 01) so only the permit check can stop it
  const live = new Map([[5, rec({ tags: ['permit'], hydraNum: '01.01' })], [6, rec({ hydraNum: '01.01' })]]);
  const plan = planWrites([row(5, 'g-mixed', 'A'), row(6, 'g-mixed', 'B')], live, new Map());
  assert.equal(plan.writes.length, 0);
  assert.ok(plan.rejected.some((r) => r.blId === null && /pozwolenie/.test(r.reason)));
});

test('planWrites: slug used by records outside the group, bad slug format, duplicate labels — rejected', () => {
  const live = new Map([[1, rec()], [2, rec()]]);
  const owners = new Map([['g-taken', new Set([99])]]);
  assert.match(planWrites([row(1, 'g-taken', 'A'), row(2, 'g-taken', 'B')], live, owners).rejected.map((r) => r.reason).join(), /już używany/);
  assert.match(planWrites([row(1, 'sharg-777', 'A'), row(2, 'sharg-777', 'B')], live, new Map()).rejected.map((r) => r.reason).join(), /poza formatem/);
  assert.match(planWrites([row(1, 'g-x', 'A'), row(2, 'g-x', 'a')], live, new Map()).rejected.map((r) => r.reason).join(), /tę samą etykietę/);
});

// ── payload ──────────────────────────────────────────────────────────────────

test('RED PROOF: the write payload holds only the record id and the two extra fields', () => {
  const p = writePayload(119068, KEYS, { slug: 'g-jsb-exact', blId: 1, label: '4,5 mm' });
  assert.deepEqual(Object.keys(p).sort(), ['inventory_id', 'product_id', 'text_fields']);
  assert.deepEqual(p, {
    inventory_id: 119068,
    product_id: 1,
    text_fields: { extra_field_33140: 'g-jsb-exact', extra_field_33141: '4,5 mm' },
  });
});

// ── static checks of the scripts ─────────────────────────────────────────────

test('variant-groups-write: BL reads only via readonly.ts, the write guarded by assertExternalProd, one write method', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/variant-groups-write.ts'), 'utf8');
  assert.match(src, /from '\.\.\/src\/lib\/baselinker\/readonly'/);
  assert.match(src, /assertExternalProd\(/);
  const methods = [...src.matchAll(/blCall\(\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(methods)], ['addInventoryProduct']);
  assert.match(src, /writePayload\(/, 'the payload comes from writePayload, nothing built inline');
  const lib = fs.readFileSync(path.join(ROOT, 'scripts/lib/variantRecords.ts'), 'utf8');
  assert.match(lib, /from '\.\.\/\.\.\/src\/lib\/baselinker\/readonly'/);
  assert.doesNotMatch(lib, /blCall|baselinker\/client/);
});

test('variant-candidates: read-only — no blCall; BL and feeds through the audit loader (readonly.ts)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/variant-candidates.ts'), 'utf8');
  assert.doesNotMatch(src, /\bblCall\(|baselinker\/client|addInventory|update[A-Z]/);
  assert.match(src, /loadAuditContext\(/, 'same loading as audit section E (tj D1 A)');
  assert.match(src, /variantCandidateItems\(/, 'same items as audit section E');
  const audit = fs.readFileSync(path.join(ROOT, 'scripts/audit-import.ts'), 'utf8');
  assert.match(audit, /from '\.\.\/src\/lib\/baselinker\/readonly'/);
  assert.doesNotMatch(audit, /\bblCall\(|baselinker\/client/);
  // the audit's main() must not run when the candidate script imports it
  assert.match(audit, /if \(\/audit-import\\\.ts\$\/\.test\(process\.argv\[1\]/);
});
