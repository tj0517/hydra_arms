import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOrderAccess } from '@/lib/shop/orderAccess'
import { registerPayment } from '@/lib/shop/registerPayment'
import { shopBaseUrl } from '@/lib/siteUrl'

/**
 * Register a new payment attempt for a pending_payment order („Zapłać ponownie”).
 * Same access as the order page: order session, account, or signed token. It has to be checked
 * here too, because P24 sends whoever starts a payment back with a token for the order.
 * The e-mail comes from the order; one sent by the browser is ignored.
 */
export async function POST(req: NextRequest) {
  let body: { orderId?: unknown } | null
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const orderId = body?.orderId
  if (typeof orderId !== 'string' || !orderId) {
    return NextResponse.json({ error: 'Missing orderId' }, { status: 400 })
  }

  try {
    const { data: order } = await createAdminClient()
      .from('orders')
      .select('id, session_id, user_id, shipping_address')
      .eq('id', orderId)
      .maybeSingle()
    if (!order) return NextResponse.json({ error: 'Zamówienie nie znalezione' }, { status: 404 })

    const access = await getOrderAccess(req, order)
    if (access.kind === 'refused') {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }

    const email = (order.shipping_address as Record<string, unknown> | null)?.email
    if (typeof email !== 'string' || !email) {
      console.error(`[p24/register] order ${order.id} has no e-mail`)
      return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
    }

    const { paymentUrl } = await registerPayment(order.id, { baseUrl: shopBaseUrl(), email })
    return NextResponse.json({ payment_url: paymentUrl }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'NOT_PENDING') {
      return NextResponse.json({ error: 'Order is not pending_payment' }, { status: 409 })
    }
    console.error('[p24/register]', err)
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }
}
