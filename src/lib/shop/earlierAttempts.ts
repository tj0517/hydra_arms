import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lookupTransaction } from '@/lib/p24'
import { earlierAttemptsVerdict, mayConfirmEarly, type AttemptState, type EarlierAttempts } from '@/lib/p24/paymentState'
import { confirmEarly, finishVerified } from '@/lib/shop/earlyConfirm'

/** P24 is asked about this many attempts at a time. */
const BATCH = 5

/**
 * Asked before every new payment of an order (HA-3.17): has any earlier attempt been paid?
 * All attempts, not only the newest. A payment found here also starts the early confirmation, so
 * the order page the customer is sent to turns into „Płatność potwierdzona”.
 * Anything P24 does not answer clearly is 'unclear' — then no second payment may start.
 */
export async function checkEarlierAttempts(orderId: string): Promise<EarlierAttempts> {
  const { data: attempts, error } = await createAdminClient()
    .from('order_payments')
    .select('id, order_id, p24_session_id, amount_grosz, currency, status, claimed_at')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false })

  if (error || !attempts) {
    console.error('[earlierAttempts] reading payment attempts failed:', error?.message)
    return 'unclear'
  }

  const states: AttemptState[] = []
  for (let i = 0; i < attempts.length; i += BATCH) {
    states.push(...await Promise.all(attempts.slice(i, i + BATCH).map(async a => {
      if (a.status === 'verified') {
        finishVerified(a.id, a.order_id)
        return { status: a.status }
      }
      const { result, payment } = await lookupTransaction(a.p24_session_id)
      if (payment && mayConfirmEarly(a, Date.now())) confirmEarly(a, payment)
      return { status: a.status, lookup: result }
    })))
    // One attempt is enough to refuse a new payment; the rest need not be asked.
    const soFar = earlierAttemptsVerdict(states)
    if (soFar !== 'none_paid') return soFar
  }
  return 'none_paid'
}
