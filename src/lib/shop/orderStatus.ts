/**
 * Customer-facing order status labels (HA-3.19). One map for every account screen, so no screen
 * falls back to the raw code. Keys = `orders_status_check` (read on prod and local 2026-12-21:
 * pending_payment, paid, shipped, delivered, cancelled; migration 024 adds reservation);
 * 'pending' kept for old rows. HA-3.17: the guest list, the status page and the order page use it too.
 */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Czeka na płatność',
  pending: 'Oczekuje',
  reservation: 'Rezerwacja',
  paid: 'Opłacone',
  shipped: 'Wysłane',
  delivered: 'Dostarczone',
  cancelled: 'Anulowane',
}

export const ORDER_STATUS_COLORS: Record<string, string> = {
  pending_payment: 'bg-yellow-500',
  pending: 'bg-yellow-500',
  reservation: 'bg-blue-400',
  paid: 'bg-accent',
  shipped: 'bg-blue-400',
  delivered: 'bg-green-400',
  cancelled: 'bg-red-400',
}

/** `isReservation` = orders.is_reservation: licensed goods are collected in person, not delivered. */
export function orderStatusLabel(status: string, isReservation = false): string {
  if (isReservation && status === 'delivered') return 'Odebrane'
  return ORDER_STATUS_LABELS[status] ?? 'Status nieznany'
}
