import 'server-only'
import { createPublicClient } from '@/lib/supabase/public'
import { PUBLIC_PRODUCT_COLUMNS } from './shopCache'
import { withoutReserved } from './reservedStock'
import type { ShopCategory, ShopProduct } from '@/lib/supabase/types'

/**
 * Data for the product page (/sklep/<id>) and the variant group page (/sklep/grupa/<key>,
 * HA-3.04). Public (anon, RLS) client and PUBLIC_PRODUCT_COLUMNS only — never select('*').
 * HA-3.17: `stock` is what is left after paid and reserved items, as in the listing.
 */

type PublicClient = NonNullable<ReturnType<typeof createPublicClient>>

const MAX_GROUP_MEMBERS = 200

export async function fetchCategories(sb: PublicClient): Promise<ShopCategory[]> {
  const { data } = await sb.from('shop_categories').select('*').order('name', { ascending: true }).limit(500)
  return (data ?? []) as ShopCategory[]
}

/**
 * Up to 4 active products of the product's own category, none of `excludeIds`. A category with
 * no other product gives an empty list — the page then has no „Więcej z kategorii” section
 * (HA-3.16; it used to fill the section with products of any category). Only a product without
 * a category still gets any 4 products, under the heading „Inne produkty”.
 */
export async function fetchRelated(sb: PublicClient, product: ShopProduct, excludeIds: number[]): Promise<ShopProduct[]> {
  const exclude = `(${excludeIds.join(',')})`
  let query = sb
    .from('shop_products')
    .select(PUBLIC_PRODUCT_COLUMNS)
    .eq('is_active', true)
    .not('id', 'in', exclude)
  if (product.category_id != null) query = query.eq('category_id', product.category_id)
  const { data: related } = await query.order('name', { ascending: true }).limit(4)
  return withoutReserved((related ?? []) as unknown as ShopProduct[])
}

/** One active product by id, or null. */
export async function fetchActiveProduct(sb: PublicClient, id: number): Promise<ShopProduct | null> {
  const { data } = await sb
    .from('shop_products')
    .select(PUBLIC_PRODUCT_COLUMNS)
    .eq('id', id)
    .eq('is_active', true)
    .limit(1)
    .maybeSingle()
  if (!data) return null
  const [product] = await withoutReserved([data as unknown as ShopProduct])
  return product
}

/**
 * The active products of one variant group (exact key match), ordered by id. An unknown key
 * or a group the sync dissolved (mixed group → variant_group NULL) gives an empty list.
 */
export async function fetchGroupMembers(sb: PublicClient, key: string): Promise<ShopProduct[]> {
  const { data, error } = await sb
    .from('shop_products')
    .select(PUBLIC_PRODUCT_COLUMNS)
    .eq('variant_group', key)
    .eq('is_active', true)
    .order('id', { ascending: true })
    .limit(MAX_GROUP_MEMBERS)
  if (error) throw new Error(`group fetch failed: ${error.message}`)
  return withoutReserved((data ?? []) as unknown as ShopProduct[])
}
