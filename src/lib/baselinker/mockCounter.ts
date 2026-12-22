/**
 * In-process BL addOrder call counter per Supabase order_id.
 * Only used when BASELINKER_MOCK=true; the real BL client path is not touched.
 * Module-level state — survives within a single Next.js dev server process.
 */
const counters = new Map<string, number>()

/** HA-2.02: delivery part of the last addOrder payload per order — no buyer data is kept. */
export interface BlMockDelivery {
  delivery_method: string
  delivery_price: number
  admin_comments?: string
  delivery_point_id?: string
  delivery_point_name?: string
  delivery_point_address?: string
  delivery_point_postcode?: string
  delivery_point_city?: string
  /** HA-3.17: a reservation is sent as not paid, in its own status. */
  paid?: number
  order_status_id?: number
  payment_method?: string
}
const deliveries = new Map<string, BlMockDelivery>()

/** HA-3.04: product lines of the last addOrder payload per order — which concrete product BL gets. */
export interface BlMockProductLine {
  product_id: string
  name: string
  sku: string
  quantity: number
}
const productLines = new Map<string, BlMockProductLine[]>()

export function recordBlMockDelivery(orderId: string, d: BlMockDelivery & { products?: readonly BlMockProductLine[] }): void {
  if (d.products) {
    productLines.set(orderId, d.products.map(p => ({ product_id: p.product_id, name: p.name, sku: p.sku, quantity: p.quantity })))
  }
  deliveries.set(orderId, {
    delivery_method: d.delivery_method,
    delivery_price: d.delivery_price,
    admin_comments: d.admin_comments,
    delivery_point_id: d.delivery_point_id,
    delivery_point_name: d.delivery_point_name,
    delivery_point_address: d.delivery_point_address,
    delivery_point_postcode: d.delivery_point_postcode,
    delivery_point_city: d.delivery_point_city,
    paid: d.paid,
    order_status_id: d.order_status_id,
    payment_method: d.payment_method,
  })
}

export function getBlMockDelivery(orderId: string): BlMockDelivery | null {
  return deliveries.get(orderId) ?? null
}

export function getBlMockProducts(orderId: string): BlMockProductLine[] | null {
  return productLines.get(orderId) ?? null
}

export function incrementBlMockCounter(orderId: string): void {
  counters.set(orderId, (counters.get(orderId) ?? 0) + 1)
}

export function getBlMockCounter(orderId: string): number {
  return counters.get(orderId) ?? 0
}

export function resetBlMockCounter(orderId: string): void {
  counters.delete(orderId)
  deliveries.delete(orderId)
  productLines.delete(orderId)
}

/**
 * HA-3.17: BaseLinker orders whose status the staff changed, by BL order id → status name. Set by a
 * test through /api/shop/dev/bl-mock-counter; answered by the mock getOrders / getOrderStatusList.
 */
const orderStatusNames = new Map<number, string>()

export function setBlMockOrderStatus(blOrderId: number, statusName: string): void {
  orderStatusNames.set(blOrderId, statusName)
}

export function getBlMockOrders(): { order_id: number; status_id: number; status_name: string }[] {
  return [...orderStatusNames].map(([order_id, status_name], i) => ({ order_id, status_id: i + 1, status_name }))
}
