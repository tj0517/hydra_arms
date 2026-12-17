import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lookupTransaction } from '@/lib/p24'
import { pendingOrderState, type PaymentState } from '@/lib/p24/paymentState'
import { rateLimit } from '@/lib/rateLimit'

const MAX_ATTEMPTS = 5

/**
 * What the order page should say about the payment (HA-3.05). Read-only.
 * Call it only after the order access check. Returns null for orders whose display does not
 * depend on the payment (shipped, delivered, cancelled).
 */
export async function getOrderPaymentState(orderId: string, orderStatus: string): Promise<PaymentState | null> {
  if (orderStatus === 'paid') return 'paid'
  if (orderStatus !== 'pending_payment') return null

  const { data: attempts, error } = await createAdminClient()
    .from('order_payments')
    .select('p24_session_id, status')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false })
    .limit(MAX_ATTEMPTS)

  if (error || !attempts) {
    console.error('[orderPaymentState] reading payment attempts failed:', error?.message)
    return 'checking'
  }

  // One open page asks at most 20 times a minute; above the limit the state is simply unknown.
  const mayAsk = rateLimit(`p24-lookup:${orderId}`, 60, 60_000).ok

  return pendingOrderState(await Promise.all(attempts.map(async a => ({
    status: a.status,
    lookup: a.status !== 'registered' ? undefined
      : mayAsk ? (await lookupTransaction(a.p24_session_id)).result : 'unknown' as const,
  }))))
}
