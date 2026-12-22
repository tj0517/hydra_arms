/** Maps Polish BL status name → our internal status string */
export function mapBLStatus(statusName: string): string {
  const n = statusName.toLowerCase()
  if (/anulowa|zwrot|reject/.test(n))            return 'cancelled'
  if (/dostarczon|odebran|zrealizow/.test(n))    return 'delivered'
  if (/wysłan|wysyłk|transit|transport/.test(n)) return 'shipped'
  return 'paid'
}

/**
 * The same for a reservation of licensed goods (HA-3.17): cancelled, collected, or null = leave it
 * a reservation. Never 'paid' or 'shipped', whatever the staff call their statuses, and stricter
 * about „odebrane”: „Do odebrania” and „Nieodebrane” are not a pickup.
 */
export function mapBLReservationStatus(statusName: string): 'cancelled' | 'delivered' | null {
  const n = statusName.toLowerCase().trim()
  if (/anulowa|zwrot|reject/.test(n)) return 'cancelled'
  if (/^(odebran[aeoy]|zrealizowan[aeoy]|dostarczon[aeoy])(?!\p{L})/u.test(n)) return 'delivered'
  return null
}
