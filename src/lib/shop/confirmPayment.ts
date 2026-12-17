import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyTransaction } from '@/lib/p24'
import { markOrderPaid } from '@/lib/shop/markOrderPaid'

/** The order_payments row, as registered by us — the reference for amount and currency. */
export interface PaymentAttempt {
  id: string
  order_id: string
  p24_session_id: string
  amount_grosz: number
  currency: string
}

/** What P24 says was paid. Not trusted until the attempt matches and P24 verify succeeds. */
export interface ReportedPayment {
  orderId: number
  amount: number
  originAmount: number
  currency: string
}

export type ConfirmOutcome =
  | 'paid'
  | 'amount_mismatch' | 'currency_mismatch'
  | 'claim_failed' | 'not_found' | 'in_progress' | 'duplicate_rejected'
  | 'verify_error' | 'verify_refused'
  | 'record_failed' | 'not_claiming' | 'mark_paid_failed'

/**
 * The only path that turns a P24 payment into a paid order:
 * amount and currency check → claim → P24 verify → attempt 'verified' → markOrderPaid.
 *
 * Shared by the P24 notification (primary, HA-2.03) and the early confirmation (HA-3.05), so
 * whichever comes first takes the claim and the other one finds nothing left to do. Only a
 * successful P24 verify leads to 'paid'; a refusal, error or timeout releases the claim.
 */
export async function confirmPayment(
  attempt: PaymentAttempt,
  payment: ReportedPayment,
  opts: { source: string; verifyTimeoutMs?: number },
): Promise<ConfirmOutcome> {
  const log = `[${opts.source}]`
  const supabase = createAdminClient()

  // Check amount and currency against the registered attempt (not orders.total)
  if (payment.amount !== attempt.amount_grosz || payment.originAmount !== attempt.amount_grosz) return 'amount_mismatch'
  if (payment.currency !== attempt.currency) return 'currency_mismatch'

  // Atomically claim this attempt for P24 verify.
  //   The SQL function reads order_id from the attempt, locks order FIRST then
  //   attempt (consistent ordering), and writes all rejections under the lock.
  //   Returns:
  //     'claimed'            — this attempt now owns the verify call
  //     'in_progress'        — same attempt already 'claiming' (concurrent)
  //     'duplicate_rejected' — SQL wrote status+p24_order_id; nothing for us to do
  //     'not_found'          — attempt disappeared (defensive; should not happen)
  const { data: claim, error: claimErr } = await supabase.rpc('p24_claim_for_verify', {
    p_attempt_id: attempt.id,
    p_p24_order_id: payment.orderId,
  })
  if (claimErr) {
    console.error(`${log} p24_claim_for_verify failed:`, claimErr)
    return 'claim_failed'
  }
  if (claim === 'not_found') return 'not_found'
  if (claim === 'in_progress') {
    console.warn(`${log} in_progress: attempt=${attempt.id}`)
    return 'in_progress'
  }
  if (claim === 'duplicate_rejected') {
    // SQL function wrote status=duplicate_rejected + p24_order_id under the lock
    console.warn(`${log} duplicate_rejected (SQL): attempt=${attempt.id} p24_orderId=${payment.orderId}`)
    return 'duplicate_rejected'
  }
  if (claim !== 'claimed') {
    console.error(`${log} unexpected claim result for attempt=${attempt.id}`)
    return 'claim_failed'
  }

  // Verify with P24. On any failure, release the claim so the next try starts cleanly.
  let verified = false
  let failure: 'verify_error' | 'verify_refused' = 'verify_refused'
  try {
    verified = await verifyTransaction(
      attempt.p24_session_id, payment.orderId, payment.amount, payment.currency, opts.verifyTimeoutMs,
    )
  } catch (verifyErr) {
    console.error(`${log} verifyTransaction threw:`, verifyErr)
    failure = 'verify_error'
  }
  if (!verified) {
    const { error: releaseErr } = await supabase.rpc('p24_release_claim', { p_attempt_id: attempt.id })
    if (releaseErr) console.error(`${log} release failed after ${failure}:`, releaseErr)
    return failure
  }

  // Conditional update: only if the attempt is still 'claiming'. Zero rows is unexpected.
  const { data: updated, error: verifyUpdateErr } = await supabase
    .from('order_payments')
    .update({
      status: 'verified',
      p24_order_id: payment.orderId,
      verified_at: new Date().toISOString(),
    })
    .eq('id', attempt.id)
    .eq('status', 'claiming')
    .select('id')
  if (verifyUpdateErr) {
    console.error(`${log} failed to mark attempt verified:`, verifyUpdateErr)
    return 'record_failed'
  }
  if (!updated?.length) {
    console.error(`${log} attempt no longer claiming after verify:`, attempt.id)
    return 'not_claiming'
  }

  // Idempotent. If it fails the attempt stays 'verified' and the caller's recovery path calls it again.
  try {
    await markOrderPaid(attempt.order_id)
  } catch (paidErr) {
    console.error(`${log} markOrderPaid failed:`, paidErr)
    return 'mark_paid_failed'
  }
  return 'paid'
}
