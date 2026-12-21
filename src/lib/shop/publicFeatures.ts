/**
 * HA-3.15 — product parameters never shown to customers. The import (`xml-integration/bl-match-key.ts`)
 * writes them into BaseLinker `features` for internal matching; they name the wholesaler.
 * The data stays in BaseLinker and Supabase — only the product page hides them.
 * One explicit list on purpose: a new supplier parameter is added here by hand
 * (`publicFeatures.test.ts` checks the list against bl-match-key).
 */
export const HIDDEN_FEATURE_KEYS: readonly string[] = ['SKU Kolba', 'SKU Sharg', 'SKU Spechurt', 'Źródło opisu'];

const hidden = new Set(HIDDEN_FEATURE_KEYS.map(k => k.trim().toLocaleLowerCase('pl')));

/** True when a parameter name may be shown on the product page. */
export function isPublicFeature(key: string): boolean {
  return !hidden.has(key.trim().toLocaleLowerCase('pl'));
}

/** `features` as table rows, without the hidden supplier parameters. */
export function publicFeatureEntries(features: Record<string, string> | null | undefined): [string, string][] {
  return features ? Object.entries(features).filter(([k]) => isPublicFeature(k)) : [];
}
