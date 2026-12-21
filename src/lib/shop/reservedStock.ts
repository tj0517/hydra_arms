import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Stock minus what other orders have taken (paid, or reserved), for the product page and the cart
 * check (HA-3.17). The rule itself lives in one place: the view shop_reserved_stock (migration 024),
 * which the listing and the checkout read too.
 * If the read fails the stock stays as it is: the checkout refuses a taken item on its own.
 */
export async function withoutReserved<T extends { id: number; stock: number }>(products: T[]): Promise<T[]> {
  if (!products.length) return products
  try {
    const { data, error } = await createAdminClient()
      .from('shop_reserved_stock')
      .select('product_id, qty')
      .in('product_id', products.map(p => p.id))
    if (error) throw new Error(error.message)
    const taken = new Map((data ?? []).map(r => [r.product_id, r.qty]))
    return products.map(p => ({ ...p, stock: Math.max(0, p.stock - (taken.get(p.id) ?? 0)) }))
  } catch (err) {
    console.error('[reservedStock] read failed:', err instanceof Error ? err.message : 'unknown')
    return products
  }
}
