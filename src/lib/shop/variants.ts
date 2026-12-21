/**
 * Variant groups in the shop (HA-3.04). Pure helpers shared by the listing card, the group
 * page, the /sklep/<id> redirect and the cart — no server-only imports.
 *
 * Group page (tj D1 A, 2026-12-09): `/sklep/grupa/<group key>?wariant=<product id>`, canonical
 * without `?wariant`. The key is the BL „Grupa wariantów” value as stored in
 * shop_products.variant_group; panel values may hold spaces, Polish letters, '/' or '%', so it
 * always goes through encodeURIComponent and is decoded defensively (a malformed key → 404).
 */

export const GROUP_PATH = '/sklep/grupa'

/** Address of a group page; with a variant id, that variant is pre-selected. */
export function groupHref(group: string, variantId?: number | null): string {
  const base = `${GROUP_PATH}/${encodeURIComponent(group)}`
  return variantId != null ? `${base}?wariant=${variantId}` : base
}

/**
 * The group key from the route segment. Next hands the segment over still percent-encoded
 * for some characters, so it is decoded once here; a malformed escape → null (404, never 500).
 */
export function decodeGroupKey(segment: string): string | null {
  let key: string
  try {
    key = decodeURIComponent(segment)
  } catch {
    return null
  }
  key = key.trim()
  return key.length > 0 && key.length <= 200 ? key : null
}

/** `?wariant=` → a product id, or null for anything that is not a plain positive integer. */
export function parseVariantParam(raw: string | string[] | undefined): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw
  if (!v || !/^\d{1,15}$/.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

interface VariantLike {
  id: number
  price: number | null
  stock: number
}

/**
 * Default variant = the listing card's representative rule (migration 021): available first
 * (stock > 0), then cheapest (no price last), then lowest id.
 */
export function defaultVariant<T extends VariantLike>(members: readonly T[]): T | null {
  let best: T | null = null
  for (const m of members) {
    if (best === null || compareVariants(m, best) < 0) best = m
  }
  return best
}

function compareVariants(a: VariantLike, b: VariantLike): number {
  const av = a.stock > 0 ? 0 : 1
  const bv = b.stock > 0 ? 0 : 1
  if (av !== bv) return av - bv
  if (a.price !== b.price) {
    if (a.price === null) return 1
    if (b.price === null) return -1
    return a.price - b.price
  }
  return a.id - b.id
}

/**
 * The selected variant: `?wariant=` only when it names a member of THIS group (members are
 * already the group's active products); anything else — unknown id, another group's product,
 * garbage — falls back to the default variant.
 */
export function selectVariant<T extends VariantLike>(members: readonly T[], wanted: number | null): T | null {
  if (wanted !== null) {
    const hit = members.find(m => m.id === wanted)
    if (hit) return hit
  }
  return defaultVariant(members)
}

/**
 * Rank of a clothing size label (HA-3.15): XS < S < M < L < XL < XXL < 3XL…
 * „XXL” and „2XL” are the same size. null = not a clothing size.
 */
export function clothingSizeRank(label: string): number | null {
  const m = /^(\d+)?(X*)([SML])$/.exec(label.trim().toUpperCase())
  if (!m) return null
  const [, digits, xs, base] = m
  if (base === 'M') return digits || xs ? null : 0
  // „3XL” = XXXL: a count ≥ 2 followed by exactly one X; „1XL” and „2XXL” are not sizes.
  if (digits && (xs !== 'X' || Number(digits) < 2)) return null
  const n = digits ? Number(digits) : xs.length
  return base === 'S' ? -(1 + n) : 1 + n
}

/**
 * Picker order, members without a label last (by id):
 * - every labelled member is a clothing size → XS, S, M, L, XL, XXL, 3XL… (HA-3.15);
 * - otherwise by label, natural and Polish (numeric sizes ascending), then id.
 */
export function sortForPicker<T extends { id: number; variant_label: string | null }>(members: readonly T[]): T[] {
  const coll = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' })
  const labelled = members.filter(m => m.variant_label !== null)
  const bySize = labelled.length > 0 && labelled.every(m => clothingSizeRank(m.variant_label as string) !== null)
  return [...members].sort((a, b) => {
    if (a.variant_label === null || b.variant_label === null) {
      if (a.variant_label !== b.variant_label) return a.variant_label === null ? 1 : -1
      return a.id - b.id
    }
    if (bySize) {
      const d = (clothingSizeRank(a.variant_label) as number) - (clothingSizeRank(b.variant_label) as number)
      if (d !== 0) return d
    }
    return coll.compare(a.variant_label, b.variant_label) || a.id - b.id
  })
}

/**
 * The label a variant shows in the picker: „Wariant”, else „Wariant <id>”.
 * HA-3.15: never the SKU — supplier SKUs carry the wholesaler's name (SPECHURT-…).
 * The id is already public (`?wariant=<id>` in the group URL).
 */
export function pickerLabel(p: { id: number; variant_label: string | null }): string {
  return p.variant_label ?? `Wariant ${p.id}`
}

const endsWithLabel = (name: string, label: string) =>
  name.toLocaleLowerCase('pl').trimEnd().endsWith(label.toLocaleLowerCase('pl'))

/**
 * Cart line name with the variant label. HA-3.02 size records already end with
 * „ — <label>”, so the label is added only when the name does not already end with it.
 */
export function cartLineName(p: { name: string; variant_label?: string | null }): string {
  const label = p.variant_label?.trim()
  if (!label || endsWithLabel(p.name, label)) return p.name
  return `${p.name} — ${label}`
}

/** A group's shared name: the representative's name without its own „ — <label>” suffix. */
export function groupBaseName(p: { name: string; variant_label?: string | null }): string {
  const label = p.variant_label?.trim()
  if (!label) return p.name
  const suffix = ` — ${label}`
  return p.name.endsWith(suffix) ? p.name.slice(0, -suffix.length) : p.name
}
