import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOrderAccess } from '@/lib/shop/orderAccess'
import { getOrderPaymentState } from '@/lib/shop/orderPaymentState'
import { getSiblingSessionId } from '@/lib/shop/orderSession'

// The early confirmation runs after the response; see src/lib/shop/earlyConfirm.ts for why 25 s.
export const maxDuration = 25

const PRIVATE = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }

/** What a visitor with only the signed token gets. Personal and locker columns are never read. */
async function tokenView(supabase: ReturnType<typeof createAdminClient>, id: string) {
  const { data: order, error } = await supabase
    .from('orders')
    .select('id, status, is_reservation, total, fulfillment_route, shipping_method, shipping_cost')
    .eq('id', id)
    .single()
  if (error || !order) throw new Error('order read failed')

  const { data: items } = await supabase
    .from('order_items')
    .select('quantity, unit_price, product_snapshot')
    .eq('order_id', id)

  return {
    id: order.id,
    status: order.status,
    is_reservation: order.is_reservation,
    total: order.total,
    fulfillment_route: order.fulfillment_route,
    shipping_method: order.shipping_method,
    shipping_cost: order.shipping_cost,
    items: (items ?? []).map(item => {
      const snapshot = item.product_snapshot as Record<string, unknown> | null
      return {
        quantity: item.quantity,
        unit_price: item.unit_price,
        product_snapshot: { name: snapshot?.name ?? null, images: snapshot?.images ?? null },
      }
    }),
    payment_state: await getOrderPaymentState(order.id, order.status),
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  try {
    const supabase = createAdminClient()

    const { data: ownership, error: ownershipError } = await supabase
      .from('orders')
      .select('id, session_id, user_id')
      .eq('id', id)
      .single()

    if (ownershipError || !ownership) {
      return NextResponse.json({ error: 'Zamówienie nie znalezione' }, { status: 404 })
    }

    // The order session (or the account), or a signed token — the token shows no personal data.
    const access = await getOrderAccess(req, ownership)
    if (access.kind === 'refused') {
      // HA-3.19: a signed-in customer asking for someone else's order gets the same 404 as for an
      // order that does not exist, so the answer does not confirm that the id is real.
      if (access.status === 403) {
        return NextResponse.json({ error: 'Zamówienie nie znalezione' }, { status: 404 })
      }
      return NextResponse.json({ error: access.error }, { status: access.status })
    }
    if (access.kind === 'token') {
      return NextResponse.json(await tokenView(supabase, ownership.id), { headers: PRIVATE })
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, status, is_reservation, total, shipping_address, fulfillment_route, shipping_method, shipping_cost, delivery_point_id, delivery_point_name, delivery_point_address, delivery_point_postcode, delivery_point_city, created_at, session_id, user_id')
      .eq('id', id)
      .single()

    if (orderError || !order) {
      return NextResponse.json({ error: 'Zamówienie nie znalezione' }, { status: 404 })
    }

    const { data: items } = await supabase
      .from('order_items')
      .select('quantity, unit_price, product_snapshot')
      .eq('order_id', id)

    // A split checkout (mixed cart) creates two orders — surface the other
    // half so the customer isn't only ever shown the shipped leg.
    let related_order: { id: string; fulfillment_route: string | null; status: string; is_reservation: boolean } | null = null
    const siblingSessionId = order.session_id ? getSiblingSessionId(order.session_id) : null
    if (siblingSessionId) {
      const { data: sibling } = await supabase
        .from('orders')
        .select('id, fulfillment_route, status, is_reservation, user_id')
        .eq('session_id', siblingSessionId)
        .single()
      // Defense in depth: only surface it if it genuinely belongs to the same
      // party (same user, or both guest orders) — should always hold true
      // since the sibling session id is only derivable from this exact order.
      if (sibling && sibling.user_id === order.user_id) {
        related_order = {
          id: sibling.id, fulfillment_route: sibling.fulfillment_route,
          status: sibling.status, is_reservation: sibling.is_reservation,
        }
      }
    }

    const payment_state = await getOrderPaymentState(order.id, order.status)

    const { session_id: _, user_id: __, ...safeOrder } = order
    return NextResponse.json({ ...safeOrder, items: items ?? [], related_order, payment_state }, { headers: PRIVATE })
  } catch {
    return NextResponse.json({ error: 'Wewnętrzny błąd serwera' }, { status: 500 })
  }
}
