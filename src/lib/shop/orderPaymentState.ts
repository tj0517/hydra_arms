import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lookupTransaction, probeEarlyVerify } from '@/lib/p24'
import { markOrderPaid } from '@/lib/shop/markOrderPaid'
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

  // PROBE HA-3.05 — temporary, demo branch only: early verify for the one test order named "Sonda".
  const db = createAdminClient()
  const { data: o } = await db.from('orders').select('is_test, shipping_address').eq('id', orderId).single()
  if (o?.is_test && (o.shipping_address as { lastName?: string } | null)?.lastName === 'Sonda') {
    const { data: a } = await db.from('order_payments').select('id, p24_session_id, amount_grosz, currency, status').eq('order_id', orderId).eq('status', 'registered').limit(1).maybeSingle()
    if (!a) return 'checking'
    const r = await probeEarlyVerify(a.p24_session_id, a.amount_grosz, a.currency).catch(e => { console.error('[probe] threw', (e as Error).name); return null })
    if (!r?.ok) return 'checking'
    const { data: claim } = await db.rpc('p24_claim_for_verify', { p_attempt_id: a.id, p_p24_order_id: r.orderId })
    console.log(`[probe] claim=${claim}`)
    if (claim !== 'claimed') return 'checking'
    await db.from('order_payments').update({ status: 'verified', p24_order_id: r.orderId, verified_at: new Date().toISOString() }).eq('id', a.id).eq('status', 'claiming')
    await markOrderPaid(orderId)
    return 'paid'
  }

  // One open page asks at most 20 times a minute; above the limit the state is simply unknown.
  const mayAsk = rateLimit(`p24-lookup:${orderId}`, 60, 60_000).ok

  return pendingOrderState(await Promise.all(attempts.map(async a => ({
    status: a.status,
    lookup: a.status !== 'registered' ? undefined
      : mayAsk ? await lookupTransaction(a.p24_session_id) : 'unknown' as const,
  }))))
}
