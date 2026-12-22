import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { addOrder } from '@/lib/baselinker/client'
import { incrementBlMockCounter, recordBlMockDelivery } from '@/lib/baselinker/mockCounter'
import { BL_ORDER_COLUMNS, buildBlOrderParams } from '@/lib/shop/blOrderPayload'
import { canPushToBaseLinker } from '@/lib/shop/shopMode'

export type ReservationPush = 'sent' | 'mode_off' | 'no_status_id' | 'not_applicable' | 'failed'

/** BaseLinker status of a new reservation; null = BASELINKER_STATUS_RESERVATION missing or not a number. */
function reservationStatusId(): number | null {
  const raw = process.env.BASELINKER_STATUS_RESERVATION?.trim() ?? ''
  return /^[1-9]\d*$/.test(raw) ? Number(raw) : null
}

/**
 * Sends a reservation of licensed goods to BaseLinker as NOT paid, in its own status (HA-3.17).
 * Called right after the checkout and again by /api/shop/orders/sync until it succeeds.
 * Without the status id nothing is sent: any other status would tell the staff it is a paid order.
 * Never throws — the reservation is valid without BaseLinker, and its stock is held by the database.
 */
export async function pushReservation(orderId: string, opts: { blockedRetries: number }): Promise<ReservationPush> {
  if (!canPushToBaseLinker()) {
    console.log('[pushReservation] skipped — SHOP_MODE does not allow BaseLinker pushes')
    return 'mode_off'
  }
  const statusId = reservationStatusId()
  if (statusId === null) {
    console.warn(`[pushReservation] not sent, BASELINKER_STATUS_RESERVATION not set: order=${orderId}`)
    return 'no_status_id'
  }

  try {
    const supabase = createAdminClient()
    // The row decides: only an unsent reservation that is not a test order (HA-2.08).
    const { data: order } = await supabase
      .from('orders')
      .select(BL_ORDER_COLUMNS)
      .eq('id', orderId)
      .eq('status', 'reservation')
      .eq('is_test', false)
      .is('baselinker_order_id', null)
      .maybeSingle()
    if (!order?.shipping_address) return 'not_applicable'

    const { data: items } = await supabase
      .from('order_items')
      .select('quantity, unit_price, product_snapshot')
      .eq('order_id', orderId)
    if (!items?.length) return 'not_applicable'

    const params = buildBlOrderParams(order, items, statusId, { reservation: true })
    const blOrderId = await addOrder(params, { blockedRetries: opts.blockedRetries })
    if (process.env.BASELINKER_MOCK === 'true') {
      incrementBlMockCounter(orderId)
      recordBlMockDelivery(orderId, params)
    }

    const { error } = await supabase.from('orders').update({ baselinker_order_id: blOrderId }).eq('id', orderId)
    if (error) {
      console.error(`[pushReservation] sent, but the BL id was not saved: order=${orderId} bl=${blOrderId}`, error.message)
      return 'failed'
    }
    console.log(`[pushReservation] BL order created: ${blOrderId} → order: ${orderId}`)
    return 'sent'
  } catch (err) {
    console.error(`[pushReservation] failed (non-fatal): order=${orderId}`, err)
    return 'failed'
  }
}
