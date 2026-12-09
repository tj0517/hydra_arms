/**
 * Variant groups from separate products (HA-3.03) — the pure part of
 * scripts/variant-candidates.ts (read-only CSV) and scripts/variant-groups-write.ts (BL write).
 *
 *   grouping   — never here: ungroupedVariantCandidates / variantKeyOf in import-audit.ts, the same
 *                function as audit section E; records with „Grupa wariantów” filled are set aside
 *   slug       — `g-<producer>-<base>`: deterministic, ASCII, ≤ 64 chars, never `<supplier>-<id>`
 *                (HA-3.02 size groups) because of the `g-` prefix; a short hash of the grouping key
 *                is appended when the text is cut or the slug is already taken
 *   label      — the parameter value in readable form (`4,5 mm`, `3-9x40`, `XL`)
 *   CSV        — one row per record, `zatwierdz` left empty for tj / the client
 *   validation — approved rows (`zatwierdz` = `tak`) against the records as BL holds them now:
 *                the record exists, both fields are empty, the group has ≥ 2 records, the group
 *                does not mix permit / pickup / 18+, the slug is not used outside the group.
 *                A failed row rejects its whole group: nothing of a group is written unless all
 *                of it can be. A mixed group is rejected, never "resolved".
 *   payload    — inventory_id + product_id + text_fields with the two extra fields, nothing else
 *
 * No I/O, no BaseLinker calls.
 */

import { createHash } from 'crypto';
import {
  age18Of,
  effectivePermit,
  foldText,
  pickupOf,
  variantKeyOf,
  type VariantGroup,
  type VariantItem,
  type VariantKind,
} from './import-audit';
import type { SizeFieldKeys } from './size-records';

// ── Slug and label ───────────────────────────────────────────────────────────

export const SLUG_PREFIX = 'g-';
export const SLUG_MAX = 64;
const SLUG_RE = /^g-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const slugify = (s: string) => foldText(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const shortHash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 6);

/** A slug this task may write: `g-` + lower-case ASCII words joined by `-`, at most SLUG_MAX chars. */
export function isCandidateSlug(slug: string): boolean {
  return slug.length <= SLUG_MAX && SLUG_RE.test(slug);
}

/**
 * Slugs for grouping keys (`<producer>|<base>`), deterministic: keys are taken in sorted order;
 * the plain slug when it fits and is free, otherwise the cut slug + `-<6 hex of sha1(key)>`.
 * `taken` = „Grupa wariantów” values already in the catalogue (they are never reused).
 */
export function assignSlugs(keys: Iterable<string>, taken: ReadonlySet<string>): Map<string, string> {
  const used = new Set(taken);
  const out = new Map<string, string>();
  for (const key of [...new Set(keys)].sort()) {
    const [brand, base] = key.split('|');
    const words = slugify(`${brand ?? ''} ${base ?? ''}`) || 'grupa';
    const plain = `${SLUG_PREFIX}${words}`;
    let slug = plain;
    if (plain.length > SLUG_MAX || used.has(plain)) {
      slug = `${plain.slice(0, SLUG_MAX - 7).replace(/-+$/, '')}-${shortHash(key)}`;
    }
    if (used.has(slug)) throw new Error(`slug collision that a hash did not resolve: ${slug}`);
    used.add(slug);
    out.set(key, slug);
  }
  return out;
}

const UNIT = /(\d)(mm|cm|in)\b/g;
const DECIMAL = /(\d)\.(\d)/g;

/** The parameter value as the client reads it: `4.5mm` → `4,5 mm`, `xl` → `XL`, `22 lr` → `22 LR`. */
export function variantLabel(kind: VariantKind, value: string): string {
  let s = value.trim().replace(DECIMAL, '$1,$2').replace(UNIT, '$1 $2');
  if (kind === 'rozmiar') s = s.toUpperCase();
  if (kind === 'kaliber') s = s.replace(/\b(?!mm\b)([a-z]{1,4})\b/g, (m) => m.toUpperCase());
  return s;
}

// ── Candidate rows ───────────────────────────────────────────────────────────

/** What a candidate needs beyond VariantItem: the BL record's own fields. */
export interface CandidateItem extends VariantItem {
  variantGroup: string;
  sku: string;
  tags: string[];
  /** category as shown to the client, e.g. `06.02 Lunety` */
  category: string;
}

export interface GroupMix {
  permit: boolean;
  pickup: boolean;
  age18: boolean;
  /** members differ in permit, pickup-only or 18+ */
  mixed: boolean;
}

/** One rule for the CSV column `mieszana` and for the write validation. */
export function groupMix(members: ReadonlyArray<{ tags: readonly string[]; hydraNum: string | null }>): GroupMix {
  const differ = (f: (m: { tags: readonly string[]; hydraNum: string | null }) => boolean) => new Set(members.map(f)).size > 1;
  const permit = differ((m) => effectivePermit(m.tags));
  const pickup = differ((m) => pickupOf(m.tags, m.hydraNum));
  const age18 = differ((m) => age18Of(m.tags));
  return { permit, pickup, age18, mixed: permit || pickup || age18 };
}

export const CANDIDATE_HEADERS = [
  'grupa', 'parametr', 'wartosc', 'bl_id', 'sku', 'nazwa', 'kategoria',
  'permit', 'odbior_osobisty', 'age_18', 'mieszana', 'slug_grupy', 'etykieta_wariantu', 'zatwierdz',
] as const;

const yn = (b: boolean) => (b ? 'tak' : 'nie');

/**
 * CSV rows, one per record: mixed groups first (as in audit E), then the rest in the order
 * variantGroupCandidates returns them; `grupa` = running number.
 */
export function candidateRows(groups: ReadonlyArray<VariantGroup<CandidateItem>>, slugs: ReadonlyMap<string, string>): string[][] {
  const mixedOf = new Map(groups.map((g) => [g, groupMix(g.items).mixed] as const));
  const ordered = [...groups.filter((g) => mixedOf.get(g)), ...groups.filter((g) => !mixedOf.get(g))];
  const rows: string[][] = [];
  ordered.forEach((g, n) => {
    const slug = slugs.get(g.key);
    if (!slug) throw new Error(`no slug for group ${g.key}`);
    for (const it of g.items) {
      const value = variantKeyOf(it.name, it.brand)?.attrs.get(g.kind) ?? '';
      rows.push([
        String(n + 1), g.kind, value, it.ref, it.sku, it.name, it.category,
        yn(effectivePermit(it.tags)), yn(pickupOf(it.tags, it.hydraNum)), yn(age18Of(it.tags)), yn(mixedOf.get(g)!),
        slug, value ? variantLabel(g.kind, value) : '', '',
      ]);
    }
  });
  return rows;
}

// ── Reading the approved CSV ─────────────────────────────────────────────────

/**
 * RFC 4180 CSV (`"` quoting, `""` escape) — what toCsv writes and a spreadsheet saves back. The
 * separator is `,`, or `;` when the header line has `;` and no `,` (Excel in a Polish locale).
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  const head = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = head.includes(';') && !head.includes(',') ? ';' : ',';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

export interface ApprovedRow {
  /** CSV line number (header = 1) */
  line: number;
  blId: number | null;
  rawId: string;
  slug: string;
  label: string;
}

/** Rows with `zatwierdz` = `tak` (case and spaces ignored). Missing columns → throws. */
export function approvedRows(text: string): ApprovedRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('the CSV is empty');
  const col = (name: string) => {
    const i = header.findIndex((h) => h.trim() === name);
    if (i < 0) throw new Error(`the CSV has no column "${name}" (expected the output of scripts/variant-candidates.ts)`);
    return i;
  };
  const [iId, iSlug, iLabel, iOk] = [col('bl_id'), col('slug_grupy'), col('etykieta_wariantu'), col('zatwierdz')];
  // toCsv prefixes a cell starting with = + @ with ' (spreadsheet formula guard) — undo it
  const cell = (r: string[], i: number) => (r[i] ?? '').trim().replace(/^'(?=[=+@])/, '');
  const out: ApprovedRow[] = [];
  rows.forEach((r, n) => {
    if (cell(r, iOk).toLowerCase() !== 'tak') return;
    const rawId = cell(r, iId);
    const id = /^\d+$/.test(rawId) ? Number(rawId) : null;
    out.push({ line: n + 2, blId: id, rawId, slug: cell(r, iSlug), label: cell(r, iLabel) });
  });
  return out;
}

// ── Validation against BL ────────────────────────────────────────────────────

/** A record as BL holds it at write time (getInventoryProductsData). */
export interface LiveRecord {
  tags: string[];
  hydraNum: string | null;
  variantGroup: string;
  variantLabel: string;
}

export interface PlannedWrite {
  slug: string;
  blId: number;
  label: string;
}

export interface Rejection {
  slug: string;
  /** null = the whole group */
  blId: number | null;
  line: number | null;
  reason: string;
}

export interface WritePlan {
  writes: PlannedWrite[];
  rejected: Rejection[];
  groupsAccepted: number;
  groupsRejected: number;
}

/**
 * Approved rows → what may be written. `live` = BL records by id (absent = does not exist);
 * `slugOwners` = record ids that carry each „Grupa wariantów” value in the catalogue today.
 */
export function planWrites(
  rows: readonly ApprovedRow[],
  live: ReadonlyMap<number, LiveRecord>,
  slugOwners: ReadonlyMap<string, ReadonlySet<number>>,
): WritePlan {
  const rejected: Rejection[] = [];
  const bySlug = new Map<string, ApprovedRow[]>();
  for (const r of rows) {
    const list = bySlug.get(r.slug);
    if (list) list.push(r);
    else bySlug.set(r.slug, [r]);
  }
  const idCount = new Map<number, number>();
  for (const r of rows) if (r.blId !== null) idCount.set(r.blId, (idCount.get(r.blId) ?? 0) + 1);

  const writes: PlannedWrite[] = [];
  let groupsAccepted = 0;
  let groupsRejected = 0;
  for (const [slug, list] of [...bySlug.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const before = rejected.length;
    const rowReject = (r: ApprovedRow, reason: string) => rejected.push({ slug, blId: r.blId, line: r.line, reason });
    const groupReject = (reason: string) => rejected.push({ slug, blId: null, line: null, reason });

    if (!isCandidateSlug(slug)) groupReject(`slug „${slug}” poza formatem g-… (małe litery, cyfry, „-”, ≤ ${SLUG_MAX} znaków)`);
    for (const r of list) {
      if (r.blId === null) { rowReject(r, `bl_id „${r.rawId}” nie jest numerem rekordu`); continue; }
      if ((idCount.get(r.blId) ?? 0) > 1) { rowReject(r, 'ten sam bl_id zatwierdzony więcej niż raz'); continue; }
      const rec = live.get(r.blId);
      if (!rec) { rowReject(r, 'rekord nie istnieje w katalogu'); continue; }
      if (rec.variantGroup.trim() !== '' || rec.variantLabel.trim() !== '') {
        rowReject(r, `pola już wypełnione w BL (Grupa „${rec.variantGroup}”, Wariant „${rec.variantLabel}”) — nic nie nadpisujemy`);
        continue;
      }
      if (!r.label) rowReject(r, 'pusta etykieta wariantu');
    }
    const ids = new Set(list.map((r) => r.blId).filter((id): id is number => id !== null));
    if (ids.size < 2) groupReject(`grupa ma ${ids.size} rekord(ów) — potrzeba co najmniej 2`);
    const labels = list.map((r) => r.label.toLowerCase()).filter(Boolean);
    if (new Set(labels).size < labels.length) groupReject('dwa rekordy grupy mają tę samą etykietę wariantu');
    const members = [...ids].map((id) => live.get(id)).filter((x): x is LiveRecord => x !== undefined);
    const mix = groupMix(members);
    if (mix.mixed) {
      groupReject(`grupa mieszana (${[mix.permit && 'pozwolenie', mix.pickup && 'odbiór osobisty', mix.age18 && '18+'].filter(Boolean).join(', ')}) — nie łączymy`);
    }
    const outside = [...(slugOwners.get(slug) ?? [])].filter((id) => !ids.has(id));
    if (outside.length) groupReject(`slug już używany w katalogu przez inne rekordy (${outside.slice(0, 5).join(', ')}${outside.length > 5 ? ', …' : ''})`);

    if (rejected.length > before) {
      groupsRejected++;
      if (!rejected.slice(before).some((x) => x.blId === null)) groupReject('odrzucony co najmniej jeden rekord — grupa nie jest zapisywana w części');
      continue;
    }
    groupsAccepted++;
    for (const r of list) writes.push({ slug, blId: r.blId!, label: r.label });
  }
  return { writes, rejected, groupsAccepted, groupsRejected };
}

// ── Payload ──────────────────────────────────────────────────────────────────

/**
 * The addInventoryProduct call for one record: the record id and the two extra fields — nothing
 * else (no name, SKU, price, stock, tags, category). BL keeps every text_fields key not sent, as
 * with the client's „Marża %” field under the import (HA-2.22).
 */
export function writePayload(inventoryId: number, keys: SizeFieldKeys, w: PlannedWrite): Record<string, unknown> {
  return {
    inventory_id: inventoryId,
    product_id: w.blId,
    text_fields: { [keys.group]: w.slug, [keys.label]: w.label },
  };
}
