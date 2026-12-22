import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lookupTransaction } from '@/lib/p24'
import { mayConfirmEarly } from '@/lib/p24/paymentState'
import { confirmPayment, type PaymentAttempt } from '@/lib/shop/confirmPayment'
import { markOrderPaid } from '@/lib/shop/markOrderPaid'

/** Attempts older than this are left to the P24 notification. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
/** Newer ones may still be in the customer's hands; the notification and the order page come first. */
const MIN_AGE_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 300
const BATCH = 5
/** The sync has other phases to run within its 300 s. */
const TIME_BUDGET_MS = 120_000
const VERIFY_TIMEOUT_MS = 10_000

type Attempt = PaymentAttempt & { status: string; claimed_at: string | null }

/**
 * Orders paid by a customer who never came back to the shop, when the P24 notification was lost
 * (HA-3.17). Part of /api/shop/orders/sync. The same path as the notification: claim → amount
 * check → P24 verify → markOrderPaid, so whichever comes first wins and nothing happens twice.
 * An order nobody paid for stays pending_payment.
 */
export async function confirmPendingPayments(): Promise<{ checked: number; paid: number }> {
  const result = { checked: 0, paid: 0 }
  const startedAt = Date.now()

  // Age of the attempt, not of the order: „Zapłać” may be used days after the order was placed.
  const { data, error } = await createAdminClient()
    .from('order_payments')
    .select('id, order_id, p24_session_id, amount_grosz, currency, status, claimed_at, orders!inner(status)')
    .eq('orders.status', 'pending_payment')
    .in('status', ['registered', 'claiming', 'verified'])
    .gt('created_at', new Date(startedAt - MAX_AGE_MS).toISOString())
    .lt('created_at', new Date(startedAt - MIN_AGE_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(MAX_ATTEMPTS)
  if (error || !data) {
    console.error('[pendingPayments] reading payment attempts failed:', error?.message)
    return result
  }
  const attempts = data as unknown as Attempt[]

  for (let i = 0; i < attempts.length; i += BATCH) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      console.warn(`[pendingPayments] time budget used, ${attempts.length - i} attempts left for the next run`)
      break
    }
    await Promise.all(attempts.slice(i, i + BATCH).map(async a => {
      result.checked++
      try {
        if (await confirmOne(a)) result.paid++
      } catch (err) {
        console.error(`[pendingPayments] failed: attempt=${a.id}`, err)
      }
    }))
  }
  return result
}

async function confirmOne(a: Attempt): Promise<boolean> {
  // Verified, but the order was not updated: P24 sends no more notifications after a verify.
  if (a.status === 'verified') return (await markOrderPaid(a.order_id)).changed
  if (!mayConfirmEarly(a, Date.now())) return false

  const { payment } = await lookupTransaction(a.p24_session_id)
  if (!payment) return false
  const outcome = await confirmPayment(
    a,
    { ...payment, originAmount: payment.amount },
    { source: 'orders-sync', verifyTimeoutMs: VERIFY_TIMEOUT_MS },
  )
  if (outcome !== 'paid') console.warn(`[orders-sync] outcome=${outcome} attempt=${a.id}`)
  return outcome === 'paid'
}
