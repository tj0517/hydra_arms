import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { mayConfirmEarly, type LookupPayment } from '@/lib/p24/paymentState'
import { rateLimit } from '@/lib/rateLimit'
import { confirmPayment, type PaymentAttempt } from '@/lib/shop/confirmPayment'
import { markOrderPaid } from '@/lib/shop/markOrderPaid'

/**
 * Early confirmation (HA-3.05). The P24 notification is the primary path; this is the fallback for
 * when it is late or lost (its first repeat comes after about 3 minutes).
 *
 * Runs after the response, so the customer sees „Sprawdzamy płatność…” meanwhile, and it finishes
 * even if they close the page. The order route sets maxDuration = 25: the claim is taken at the
 * earliest 5 s in, so a killed handler is gone within the 20 s after which the database treats its
 * claim as abandoned (migration 012).
 */
const NOTIFICATION_HEAD_START_MS = 5_000
const VERIFY_TIMEOUT_MS = 4_000
const MAX_TRIES_PER_HOUR = 3

// One open page asks every few seconds — keep one task per attempt on this instance. Tasks on other
// instances are stopped by the fresh read and the claim below.
const scheduled = new Set<string>()

function schedule(attemptId: string, task: () => Promise<void>) {
  if (scheduled.has(attemptId)) return
  scheduled.add(attemptId)
  after(async () => {
    try {
      await new Promise(resolve => setTimeout(resolve, NOTIFICATION_HEAD_START_MS))
      await task()
    } catch (err) {
      console.error(`[early-confirm] failed: attempt=${attemptId}`, err)
    } finally {
      scheduled.delete(attemptId)
    }
  })
}

/** P24's lookup says this attempt was paid: confirm it, unless a notification does so first. */
export function confirmEarly(attempt: PaymentAttempt, payment: LookupPayment): void {
  schedule(attempt.id, async () => {
    const { data: fresh, error } = await createAdminClient()
      .from('order_payments')
      .select('status, claimed_at')
      .eq('id', attempt.id)
      .single()
    if (error || !fresh || !mayConfirmEarly(fresh, Date.now())) return
    if (!rateLimit(`early-confirm:${attempt.id}`, MAX_TRIES_PER_HOUR, 3_600_000).ok) return

    const outcome = await confirmPayment(
      attempt,
      { ...payment, originAmount: payment.amount },
      { source: 'early-confirm', verifyTimeoutMs: VERIFY_TIMEOUT_MS },
    )
    const line = `[early-confirm] outcome=${outcome} attempt=${attempt.id}`
    if (outcome === 'paid') console.log(line)
    else console.warn(line)
  })
}

/**
 * The attempt is verified but the order was not updated. After a successful verify P24 sends no more
 * notifications, so the recovery step of the notify route may never run. markOrderPaid is idempotent.
 */
export function finishVerified(attemptId: string, orderId: string): void {
  schedule(attemptId, async () => {
    const { changed } = await markOrderPaid(orderId)
    if (changed) console.warn(`[early-confirm] finished a verified attempt: attempt=${attemptId}`)
  })
}
