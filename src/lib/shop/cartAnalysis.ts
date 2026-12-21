export type FulfillmentRoute = 'own' | 'sourced' | 'pickup'

export interface CartAnalysis {
  route: FulfillmentRoute
  label: string
  timing: string
  fast: boolean
  pickup: boolean
  isMixed: boolean
}

interface AnalysableProduct {
  product_type: string
  source_warehouse: string | null
  requires_license: boolean
  delivery_allowed: boolean
  age_min: number
  /** shop_products.pickup_only (migration 022); absent in a cart saved before HA-3.09 */
  pickup_only?: boolean
}

/**
 * Returns true when a product cannot be shipped and requires personal pickup
 * at Hydra Arms.
 *
 * pickup_only comes from the database (product_pickup_only(), migration 022): every
 * rule below plus Hydra section 01/02 of the category, which the product's own
 * columns do not show. The flags are still checked here, so an item without the
 * field (a cart saved earlier) is never less restricted than its flags say.
 * Display only — /api/shop/checkout and checkout_create_order refuse on their own.
 *
 * Flag rules (confirmed 2026-08), the same as in product_pickup_only():
 * - product_type !== 'standard'  → age_restricted / pickup_only
 * - requires_license             → license verified in person at pickup
 * - !delivery_allowed            → physical/legal delivery restriction
 * - age_min >= 18                → age verified in person at pickup
 */
export function mustPickup(p: AnalysableProduct): boolean {
  return (
    p.pickup_only === true ||
    p.product_type !== 'standard' ||
    p.requires_license ||
    !p.delivery_allowed ||
    p.age_min >= 18
  )
}

/**
 * True when the product is in Hydra Arms' own stock (source_warehouse = 'own'). Anything else —
 * a supplier name or no value — is ordered from a supplier (migration 007). One rule for the
 * route below and for the stock line on the product page (HA-3.16), so the cart, the checkout
 * and the product page cannot say different things.
 */
export function isOwnStock(p: Pick<AnalysableProduct, 'source_warehouse'>): boolean {
  return p.source_warehouse?.toLowerCase() === 'own'
}

/** A supplier product, in the customer's words — the same in the cart, the checkout and on the product page. */
export const SOURCED_NAME = 'Zamówienie u dostawcy'
export const SOURCED_TIMING = 'Dłuższy czas realizacji'

/** Returns true for an 18+ product: the age notice on the product page (HA-3.09). */
export function isAdultOnly(p: Pick<AnalysableProduct, 'product_type' | 'age_min'>): boolean {
  return p.age_min >= 18 || p.product_type === 'age_restricted'
}

export function analyzeCart(
  items: { product: AnalysableProduct }[]
): CartAnalysis {
  if (items.length === 0) {
    return { route: 'sourced', label: 'Dostawa kurierska', timing: '', fast: false, pickup: false, isMixed: false }
  }

  const hasPickup = items.some(i => mustPickup(i.product))
  const hasShippable = items.some(i => !mustPickup(i.product))
  const isMixed = hasPickup && hasShippable

  if (hasPickup) {
    return {
      route: 'pickup',
      label: isMixed
        ? 'Część produktów wymaga odbioru osobistego w Hydra Arms'
        : 'Odbiór osobisty w Hydra Arms',
      timing: 'Do uzgodnienia',
      fast: false,
      pickup: true,
      isMixed,
    }
  }

  // All items are shippable — determine timing based on stock location
  const allOwn = items.every(i => isOwnStock(i.product))

  if (allOwn) {
    return {
      route: 'own',
      label: 'Wysyłka z magazynu własnego',
      timing: 'Szybka realizacja',
      fast: true,
      pickup: false,
      isMixed: false,
    }
  }

  return {
    route: 'sourced',
    label: `${SOURCED_NAME} — wysyłka przez Hydra Arms`,
    timing: SOURCED_TIMING,
    fast: false,
    pickup: false,
    isMixed: false,
  }
}
