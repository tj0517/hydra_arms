/**
 * xml-integration/resolve-category.ts — HA-2.17
 *
 * Supplier product → Hydra category resolution, extracted verbatim from the
 * import script (resolveCategory) so the sample-feed table test can run the
 * real resolver without importing the guarded script. No behaviour change:
 *
 *   kolba    — category-map.json kolba_rules (deep leaves) first, kolba_brands fallback
 *   sharg    — category-map.json sharg_rules (name rules pinned to supplier paths,
 *              HA-2.27) first, supplier category path dictionary fallback
 *   spechurt — supplier category name → Hydra number dictionary
 *   dictionary hit on a LEAF        → that category + status `auto`
 *   hit on a PARENT / unsure rule   → that category + status `review`
 *   no match / number not in tree   → "00. DO PRZYPISANIA" + status `flag`
 */

import type { NormalizedProduct } from './types';
import { ruleMatches, shargRuleMatches, type CategoryRule, type ShargRule } from './category-rules';

export type StatusTag = 'auto' | 'review' | 'flag';

export interface CategoryMapFile {
  spechurt?: Record<string, string>;
  sharg?: Record<string, string>;
  sharg_rules?: ShargRule[];
  kolba_brands?: Record<string, string>;
  kolba_rules?: CategoryRule[];
}

/** Structural interface shared by HydraTree (import) and HydraTreeFromTxt (dry-run / tests). */
export interface HydraTreeLike {
  resolve(num: string): number | undefined;
  isLeaf(num: string): boolean;
  readonly unassignedId: number;
}

export interface ResolvedCategory {
  categoryId: number;
  status: StatusTag;
  hydraNum: string | null;
}

/** Where a product's Hydra number came from — the map entry the resolver used (HA-2.45). */
export interface CategorySource {
  hydraNum: string | null;
  forcedReview: boolean;
  /** e.g. `sharg["…path…"]`, `sharg_rules[3] name~"klucz"`, `kolba_brands["Fox"]`; null = nothing matched */
  source: string | null;
}

function describeRule(list: string, i: number, r: CategoryRule): string {
  const parts: string[] = [];
  if (r.match.attr) parts.push(`attr="${r.match.attr}"${r.match.value ? `~"${r.match.value}"` : ''}`);
  if (r.match.name) parts.push(`name~"${r.match.name}"`);
  return `${list}[${i}] ${parts.join(' ')}`;
}

/**
 * The lookup half of resolveCategory: which map entry gives this product its Hydra number.
 * Same order as the import (rules first, then brand / supplier-path dictionary).
 */
export function categorySource(p: NormalizedProduct, map: CategoryMapFile): CategorySource {
  if (p.connector === 'kolba') {
    // Rules first (can target deep leaves), brand fallback (usually branch-level)
    const rules = map.kolba_rules ?? [];
    const i = rules.findIndex((r) => ruleMatches(r, p));
    if (i >= 0) return { hydraNum: rules[i].cat, forcedReview: rules[i].review === true, source: describeRule('kolba_rules', i, rules[i]) };
    if (p.brand && map.kolba_brands?.[p.brand]) {
      return { hydraNum: map.kolba_brands[p.brand], forcedReview: false, source: `kolba_brands["${p.brand}"]` };
    }
    return { hydraNum: null, forcedReview: false, source: null };
  }
  // Sharg: name rules first (first match wins) — they split supplier paths the
  // dictionary cannot tell apart; a rule's `paths` keeps it off every other path
  if (p.connector === 'sharg') {
    const rules = map.sharg_rules ?? [];
    const i = rules.findIndex((r) => shargRuleMatches(r, p));
    if (i >= 0) return { hydraNum: rules[i].cat, forcedReview: rules[i].review === true, source: describeRule('sharg_rules', i, rules[i]) };
  }
  const dict = (map[p.connector as 'sharg' | 'spechurt'] ?? {}) as Record<string, string>;
  if (p.supplier_category_name && dict[p.supplier_category_name]) {
    return { hydraNum: dict[p.supplier_category_name], forcedReview: false, source: `${p.connector}["${p.supplier_category_name}"]` };
  }
  return { hydraNum: null, forcedReview: false, source: null };
}

export function resolveCategory(
  p: NormalizedProduct,
  map: CategoryMapFile,
  tree: HydraTreeLike,
  unknownNums: Set<string>,
): ResolvedCategory {
  const { hydraNum, forcedReview } = categorySource(p, map);

  if (!hydraNum) {
    return { categoryId: tree.unassignedId, status: 'flag', hydraNum: null };
  }

  const categoryId = tree.resolve(hydraNum);
  if (categoryId === undefined) {
    // Dictionary points at a number that isn't in the tree — treat as unmapped
    unknownNums.add(hydraNum);
    return { categoryId: tree.unassignedId, status: 'flag', hydraNum: null };
  }

  const status: StatusTag = forcedReview || !tree.isLeaf(hydraNum) ? 'review' : 'auto';
  return { categoryId, status, hydraNum };
}
