import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ShopListingItem, ShopProduct } from '@/lib/supabase/types'
import { PUBLIC_PRODUCT_COLUMNS } from './shopCache'

/**
 * Products for one Sanity "product picker" block on /sklep (HA-2.36): one small query per
 * block instead of a shared pool. Pure — no server-only / next/cache — so a test can call it
 * with its own client; the cached wrapper is getBlockProducts() in listing.ts.
 *
 * Errors throw (the cached wrapper then stores nothing, same as the listing RPCs).
 */

export type ProductBlockInput = {
  selectionMode?: 'best_sellers' | 'new_arrivals' | 'on_sale' | 'manual'
  productIds?: string[]
  limit?: number
}

const DEFAULT_LIMIT = 4

// on_sale: PostgREST cannot compare two columns, so read the newest products that have any
// price_compare and keep price_compare > price here (decision tj 2026-10-25; a DB-side
// filter is deferred until the client runs promotions).
export const ON_SALE_CANDIDATES = 200

type Client = SupabaseClient<Database>

function activeProducts(sb: Client) {
  return sb.from('shop_products').select(PUBLIC_PRODUCT_COLUMNS).eq('is_active', true)
}

// Same as the pre-HA-2.36 JS filter `images && Object.keys(images).length > 0`
// (images is always a JSON object or NULL).
function activeWithImages(sb: Client) {
  return activeProducts(sb).not('images', 'is', null).filter('images', 'neq', '{}')
}

async function run(query: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw new Error(`product block query failed: ${error.message}`)
  return (data ?? []) as ShopProduct[]
}

// ── Variant groups (HA-3.15) ─────────────────────────────────────────────────
// A block shows one card per variant group, the same card as the listing (shop_listing,
// HA-3.04): the representative member (in stock first, cheapest, lowest id), „od X zł”
// from the group's price range, the summed stock, the variant count. The card takes the
// slot of the group's first member in the block's own order; the freed slots go to the
// next products the block would show.

/** The card fields shop_listing adds to an item (ProductCard reads them). */
export type BlockCard = ShopProduct & Partial<Pick<ShopListingItem, 'price_from' | 'price_to' | 'stock_total' | 'variant_count'>>

/** Rows read per page while a block fills its slots, and the most pages one block reads. */
const FILL_PAGE = 24
const FILL_MAX_PAGES = 10

/** Block order → one row per group (its first member) or ungrouped product, at most `limit`. */
function collapse(rows: ShopProduct[], limit = Infinity): ShopProduct[] {
  const seen = new Set<string>()
  const out: ShopProduct[] = []
  for (const p of rows) {
    if (out.length >= limit) break
    if (p.variant_group) {
      if (seen.has(p.variant_group)) continue
      seen.add(p.variant_group)
    }
    out.push(p)
  }
  return out
}

/** Reads `page(from, to)` until `limit` cards are collected or the rows run out. */
async function fill(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, limit: number) {
  const rows: ShopProduct[] = []
  for (let i = 0; i < FILL_MAX_PAGES; i++) {
    const size = Math.max(FILL_PAGE, limit)
    const got = await run(page(i * size, i * size + size - 1))
    rows.push(...got)
    if (got.length < size || collapse(rows, limit).length >= limit) break
  }
  return collapse(rows, limit)
}

const priceKey = (p: ShopProduct) => (p.price == null ? Infinity : Number(p.price))

/** Listing representative: in stock first, cheapest (no price last), lowest id. */
function representative(members: ShopProduct[]): ShopProduct {
  return [...members].sort(
    (a, b) => Number(b.stock > 0) - Number(a.stock > 0) || priceKey(a) - priceKey(b) || a.id - b.id,
  )[0]
}

/** Turns each group's slot into its group card; ungrouped products stay as they are. */
async function toCards(sb: Client, slots: ShopProduct[]): Promise<BlockCard[]> {
  const groups = [...new Set(slots.flatMap((p) => (p.variant_group ? [p.variant_group] : [])))]
  if (!groups.length) return slots
  const members = await run(activeProducts(sb).in('variant_group', groups))
  const byGroup = new Map<string, ShopProduct[]>()
  for (const m of members) {
    if (!m.variant_group) continue
    byGroup.set(m.variant_group, [...(byGroup.get(m.variant_group) ?? []), m])
  }
  return slots.map((p) => {
    const group = p.variant_group ? byGroup.get(p.variant_group) : undefined
    if (!group?.length) return p
    const prices = group.flatMap((m) => (m.price == null ? [] : [Number(m.price)]))
    return {
      ...representative(group),
      price_from: prices.length ? Math.min(...prices) : null,
      price_to: prices.length ? Math.max(...prices) : null,
      stock_total: group.reduce((n, m) => n + Math.max(0, m.stock), 0),
      variant_count: group.length,
    }
  })
}

function newArrivals(sb: Client, limit: number) {
  return fill((from, to) => activeWithImages(sb).order('id', { ascending: false }).range(from, to), limit)
}

export async function resolveBlockProducts(sb: Client, block: ProductBlockInput): Promise<BlockCard[]> {
  return toCards(sb, await resolveSlots(sb, block))
}

/** The block's products in its order, one per variant group (HA-2.36 rules, HA-3.15 groups). */
async function resolveSlots(sb: Client, block: ProductBlockInput): Promise<ShopProduct[]> {
  const limit = block.limit ?? DEFAULT_LIMIT

  switch (block.selectionMode) {
    case 'new_arrivals':
      return newArrivals(sb, limit)

    case 'on_sale': {
      const candidates = await run(
        activeWithImages(sb)
          .not('price_compare', 'is', null)
          .order('id', { ascending: false })
          .limit(ON_SALE_CANDIDATES),
      )
      const onSale = candidates.filter(
        (p) => p.price_compare != null && p.price != null && p.price_compare > p.price,
      )
      return onSale.length ? collapse(onSale, limit) : newArrivals(sb, limit)
    }

    case 'manual': {
      // Schema contract: limit is ignored in manual mode; no image filter (as before HA-2.36).
      const ids = (block.productIds ?? []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0)
      if (!ids.length) return []
      const rows = await run(activeProducts(sb).in('id', ids))
      const byId = new Map(rows.map((p) => [p.id, p]))
      // preserve the order the client chose in Studio; two variants of one group → one card
      return collapse(ids.flatMap((id) => {
        const p = byId.get(id)
        return p ? [p] : []
      }))
    }

    case 'best_sellers':
    default: {
      const featured = await fill(
        (from, to) => activeWithImages(sb).eq('is_featured', true).gt('stock', 0).order('id', { ascending: false }).range(from, to),
        limit,
      )
      if (featured.length) return featured
      return fill(
        (from, to) => activeWithImages(sb).gt('stock', 0).order('id', { ascending: false }).range(from, to),
        limit,
      )
    }
  }
}
