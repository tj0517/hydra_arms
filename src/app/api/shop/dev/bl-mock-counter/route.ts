import { NextRequest, NextResponse } from 'next/server'
import { getBlMockCounter, getBlMockDelivery, getBlMockProducts, setBlMockOrderStatus } from '@/lib/baselinker/mockCounter'

// Only available when BASELINKER_MOCK=true — 404 otherwise
export async function GET(req: NextRequest) {
  if (process.env.BASELINKER_MOCK !== 'true') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const orderId = req.nextUrl.searchParams.get('orderId')
  if (!orderId) {
    return NextResponse.json({ error: 'Missing orderId' }, { status: 400 })
  }

  // delivery: delivery fields of the last mock addOrder payload (HA-2.02), never buyer data.
  // products (HA-3.04): product_id / name / sku / quantity of the payload lines — the concrete variant BL gets.
  return NextResponse.json({ orderId, count: getBlMockCounter(orderId), delivery: getBlMockDelivery(orderId), products: getBlMockProducts(orderId) })
}

/** HA-3.17: the staff change an order's status in the mock BaseLinker; the next orders/sync sees it. */
export async function POST(req: NextRequest) {
  if (process.env.BASELINKER_MOCK !== 'true') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const body = (await req.json().catch(() => ({}))) as { blOrderId?: unknown; statusName?: unknown }
  if (!Number.isSafeInteger(body.blOrderId) || typeof body.statusName !== 'string') {
    return NextResponse.json({ error: 'Missing blOrderId/statusName' }, { status: 400 })
  }
  setBlMockOrderStatus(body.blOrderId as number, body.statusName)
  return NextResponse.json({ ok: true })
}
