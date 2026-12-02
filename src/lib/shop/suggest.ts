/**
 * Product suggestions for the search fields (HA-2.44). Pure — shared by the route and tests.
 *
 * The route is public and unauthenticated, so every item is built field by field from a
 * listing row: id, slug, name, price, thumbnail. Never spread a row into the response.
 */
import type { ShopListingItem } from '@/lib/supabase/types'

export const SUGGEST_LIMIT = 6
export const SUGGEST_Q_MIN = 2
export const SUGGEST_Q_MAX = 100
/** Listing keys the suggest route passes on to loadListing (validated there, as for /sklep). */
export const SUGGEST_LISTING_KEYS = ['cat', 'stock', 'min', 'max', 'sort', 'marka', 'dostawa'] as const

export interface ProductSuggestion {
  id: number
  slug: string | null
  name: string
  price: number | null
  thumbnail: string | null
}

export interface SuggestResponse {
  total: number
  items: ProductSuggestion[]
}

type SuggestSource = Pick<ShopListingItem, 'id' | 'slug' | 'name' | 'price' | 'images'>

export function toSuggestion(row: SuggestSource): ProductSuggestion {
  const first = row.images ? Object.values(row.images)[0] : null
  return {
    id: row.id,
    slug: row.slug ?? null,
    name: row.name,
    price: row.price ?? null,
    thumbnail: typeof first === 'string' && first ? first : null,
  }
}
