import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lookupTransaction } from '@/lib/p24'
import { mayConfirmEarly, pendingOrderState, type PaymentState } from '@/lib/p24/paymentState'
import { rateLimit } from '@/lib/rateLimit'
import { confirmEarly, finishVerified } from '@/lib/shop/earlyConfirm'

const MAX_ATTEMPTS = 5

/**
 * What the order page should say about the payment (HA-3.05).
 * Call it only after the order access check: when P24 reports a payment we have not confirmed yet,
 * it also starts the early confirmation. The answer itself never says 'paid' before the order is.
 * Returns null for orders whose display does not depend on the payment (shipped, delivered, cancelled).
 */
export async function getOrderPaymentState(orderId: string, orderStatus: string): Promise<PaymentState | null> {
  if (orderStatus === 'paid') return 'paid'
  if (orderStatus !== 'pending_payment') return null

  const { data: attempts, error } = await createAdminClient()
    .from('order_payments')
    .select('id, order_id, p24_session_id, amount_grosz, currency, status, claimed_at')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false })
    .limit(MAX_ATTEMPTS)

  if (error || !attempts) {
    console.error('[orderPaymentState] reading payment attempts failed:', error?.message)
    return 'checking'
  }

  // One open page asks at most 20 times a minute; above the limit the state is simply unknown.
  const mayAsk = rateLimit(`p24-lookup:${orderId}`, 60, 60_000).ok

  return pendingOrderState(await Promise.all(attempts.map(async a => {
    if (a.status === 'verified') finishVerified(a.id, a.order_id)
    const mayConfirm = mayConfirmEarly(a, Date.now())
    if (a.status !== 'registered' && !mayConfirm) return { status: a.status }
    if (!mayAsk) return { status: a.status, lookup: 'unknown' as const }

    const { result, payment } = await lookupTransaction(a.p24_session_id)
    if (payment && mayConfirm) confirmEarly(a, payment)
    return { status: a.status, lookup: result }
  })))
}
