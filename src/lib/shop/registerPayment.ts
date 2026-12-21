import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { registerTransaction, p24PaymentUrl, getP24Mode } from '@/lib/p24'
import { buildPaymentReturnUrl } from '@/lib/shop/orderLink'
import { checkEarlierAttempts } from '@/lib/shop/earlierAttempts'
import { getCheckoutGate } from '@/lib/shop/shopMode'

type RegisterErrorCode = 'NOT_PENDING' | 'PAYMENT_FOUND' | 'PAYMENT_UNCLEAR'

function codedError(message: string, code: RegisterErrorCode): Error {
  return Object.assign(new Error(message), { code })
}

/**
 * Create a new payment attempt for a pending_payment order.
 * Uses p24_register_attempt RPC which locks the order row (FOR UPDATE)
 * before inserting — prevents two concurrent registrations from both
 * seeing 'pending_payment' and inserting duplicate attempt rows.
 * Returns the URL to redirect the customer to for payment.
 *
 * HA-3.17: first P24 is asked about every earlier attempt. Throws with code 'PAYMENT_FOUND' when
 * the money is already there and 'PAYMENT_UNCLEAR' when P24 cannot say — no new attempt then.
 * An order that is not pending_payment (paid, a reservation…) throws 'NOT_PENDING'.
 */
export async function registerPayment(
  orderId: string,
  opts: { baseUrl: string | null; email: string; description?: string },
): Promise<{ paymentUrl: string; p24SessionId: string }> {
  // HA-2.08 defence in depth: the checkout route refuses first, but this function is also
  // reached from the retry route. Throws before any DB row or outbound P24 call.
  const gate = getCheckoutGate()
  if (!gate.allowed) throw new Error(`Payment registration refused by shop-mode gate: ${gate.reason}`)

  const baseUrl = opts.baseUrl
  if (!baseUrl) throw new Error('SITE_URL is not configured')

  const earlier = await checkEarlierAttempts(orderId)
  if (earlier !== 'none_paid') {
    throw codedError(
      `New payment refused, earlier attempts: ${earlier}`,
      earlier === 'paid' ? 'PAYMENT_FOUND' : 'PAYMENT_UNCLEAR',
    )
  }

  const supabase = createAdminClient()

  const p24SessionId = crypto.randomUUID()
  const urlReturn = buildPaymentReturnUrl(baseUrl, orderId)
  const urlStatus = `${baseUrl}/api/shop/payments/p24/notify`

  // Atomically: lock order row FOR UPDATE, check pending_payment, insert attempt
  const { data: amountGrosze, error: rpcErr } = await supabase.rpc('p24_register_attempt', {
    p_order_id: orderId,
    p_session_id: p24SessionId,
    p_currency: 'PLN',
  })

  if (rpcErr) {
    if (rpcErr.message?.includes('ORDER_NOT_FOUND')) throw new Error('Order not found')
    if (rpcErr.message?.includes('ORDER_NOT_PENDING')) {
      throw codedError('Order is not pending_payment', 'NOT_PENDING')
    }
    throw new Error(`Failed to create payment attempt: ${rpcErr.message}`)
  }

  if (!amountGrosze || amountGrosze <= 0) throw new Error('Order total is zero or negative')

  const token = await registerTransaction({
    orderId: p24SessionId,
    amountGrosze,
    description: opts.description ?? `Zamówienie ${orderId.slice(0, 8).toUpperCase()}`,
    email: opts.email,
    urlReturn,
    urlStatus,
  })

  // The mock page stands in for P24, so it gets the token of the return URL as well.
  const orderToken = new URL(urlReturn).searchParams.get('t')
  const mode = getP24Mode()
  const paymentUrl = mode === 'mock'
    ? `${baseUrl}/sklep/platnosc/mock/${orderId}?sid=${p24SessionId}${orderToken ? `&t=${orderToken}` : ''}`
    : p24PaymentUrl(token)

  return { paymentUrl, p24SessionId }
}
