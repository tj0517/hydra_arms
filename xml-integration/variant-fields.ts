/**
 * „Grupa wariantów” / „Wariant” — the two BL extra fields of HA-3.02, shared by the XML import
 * (size-records.ts, scripts) and the BL → Supabase shop sync (src/lib/shop/shopSync.ts, HA-3.04).
 *
 * One parser for both, so the import and the shop never disagree on what a valid setting is:
 * both IDs unset → off; one set, a malformed or a shared ID → invalid (the run stops). Values are
 * read from a product's `text_fields` like the margin field (readMarginRaw: the plain key, or its
 * single language-suffixed copy).
 *
 * No I/O and no imports beyond margin.ts (itself import-free at runtime), so the Next.js app can
 * import it without pulling the import engine.
 */

import { readMarginRaw } from './margin';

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

/** A text field's value, trimmed; missing, non-text or blank → null. */
export function readVariantField(textFields: unknown, key: string): string | null {
  const raw = readMarginRaw(textFields, key);
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const s = String(raw).trim();
  return s === '' ? null : s;
}
