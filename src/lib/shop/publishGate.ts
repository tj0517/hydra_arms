/**
 * Publish gate of the BL → Supabase product sync (`/api/shop/sync`, scripts/baselinker-sync.ts).
 *
 * A product goes live only when the admin tagged it `approved` in BaseLinker — and never while
 * its price is unresolved (HA-3.01): the import's `price_review` tag (no purchase price in the
 * feed) or a selling price ≤ 0 keeps it inactive even with `approved`.
 */

/** Admin-owned BL tag: the product may be shown in the shop. */
export const TAG_APPROVED = 'approved';

/** Import-owned BL tag (HA-3.01): the feed has no purchase price, the selling price needs a person. */
export const TAG_PRICE_REVIEW = 'price_review';

/** Whether a synced product is active in the shop. */
export function isPublishable(tags: readonly string[], price: number): boolean {
  if (!tags.includes(TAG_APPROVED)) return false;
  if (tags.includes(TAG_PRICE_REVIEW)) return false;
  return Number.isFinite(price) && price > 0;
}
