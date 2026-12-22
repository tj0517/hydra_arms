/**
 * Sentences about an order shown on both the order page and the account order page (HA-3.17,
 * tj 2026-12-21). null = no sentence: nothing true to say beyond the status shown next to it.
 */

/** The other half of a split order. */
export function relatedOrderText(related: {
  status: string
  fulfillment_route: string | null
  is_reservation: boolean
}): string | null {
  if (related.status === 'reservation') return 'Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie'
  if (related.is_reservation && (related.status === 'delivered' || related.status === 'cancelled')) return null
  if (related.fulfillment_route === 'pickup') return 'Pozostałe produkty czekają na odbiór osobisty w osobnym zamówieniu.'
  switch (related.status) {
    case 'pending_payment':
    case 'paid':
      return 'Pozostałe produkty wyślemy kurierem w osobnym zamówieniu.'
    case 'shipped':
    case 'delivered':
      return 'Pozostałe produkty zostały wysłane kurierem w osobnym zamówieniu.'
    default:
      return null
  }
}

/** The „Odbiór osobisty” box of a pickup order. */
export function pickupText(order: { status: string; is_reservation: boolean }): string | null {
  if (!order.is_reservation) {
    return 'Zamówienie przygotowane do odbioru osobistego w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.'
  }
  return order.status === 'reservation'
    ? 'Towar czeka na Ciebie w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.'
    : null
}
