/**
 * Per-product quantity limit (HA-3.16) — one value for the cart, the product page and
 * /api/shop/checkout, which is the authority. No server-only imports: client code uses it too.
 */
export const MAX_QTY_PER_ITEM = 20

/** Most units of one product the cart may hold: its stock, never above the limit. */
export function maxCartQuantity(stock: number): number {
  return Math.max(0, Math.min(stock, MAX_QTY_PER_ITEM))
}

/** The limit as the customer reads it in the cart and on the product page. */
export const QTY_LIMIT_NOTE = `Maks. ${MAX_QTY_PER_ITEM} szt. jednego produktu`

/** Checkout refusal: names the product and the limit (audit HA-3.13 no. 18). */
export function quantityLimitMessage(productName: string): string {
  return `Produkt "${productName}": maksymalnie ${MAX_QTY_PER_ITEM} szt. w jednym zamówieniu`
}
