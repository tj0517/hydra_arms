/**
 * Customer-facing order status labels (HA-3.19). One map for every account screen, so no screen
 * falls back to the raw code. Keys = `orders_status_check` (read on prod and local 2026-12-21:
 * pending_payment, paid, shipped, delivered, cancelled); 'pending' kept for old rows.
 */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Czeka na płatność',
  pending: 'Oczekuje',
  paid: 'Opłacone',
  shipped: 'Wysłane',
  delivered: 'Dostarczone',
  cancelled: 'Anulowane',
}

export const ORDER_STATUS_COLORS: Record<string, string> = {
  pending_payment: 'bg-yellow-500',
  pending: 'bg-yellow-500',
  paid: 'bg-accent',
  shipped: 'bg-blue-400',
  delivered: 'bg-green-400',
  cancelled: 'bg-red-400',
}

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? 'Status nieznany'
}
