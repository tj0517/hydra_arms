import 'server-only'
import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { ORDER_TOKEN_HEADER, verifyOrderLinkToken } from '@/lib/shop/orderLink'
import { ORDER_SESSION_COOKIE, parseOrderSessions } from '@/lib/shop/orderSession'

/**
 * Who is asking about an order (HA-3.05):
 *   'owner' — the logged-in user it belongs to, or the browser that placed it (order session)
 *   'token' — only a valid signed token for this very order: payment and products, never personal data
 * Anything else is refused; a bad token is answered exactly like no token.
 */
export type OrderAccess =
  | { kind: 'owner' }
  | { kind: 'token' }
  | { kind: 'refused'; status: 401 | 403; error: string }

export async function getOrderAccess(
  req: NextRequest,
  order: { id: string; session_id: string | null; user_id: string | null },
): Promise<OrderAccess> {
  const serverClient = await createClient()
  const { data: { user } } = await serverClient.auth.getUser()

  if (user) {
    if (order.user_id === user.id) return { kind: 'owner' }
  } else {
    const sessions = parseOrderSessions(req.cookies.get(ORDER_SESSION_COOKIE)?.value)
    if (order.session_id && sessions.includes(order.session_id)) return { kind: 'owner' }
  }

  if (verifyOrderLinkToken(order.id, req.headers.get(ORDER_TOKEN_HEADER)) === 'ok') return { kind: 'token' }

  return user
    ? { kind: 'refused', status: 403, error: 'Brak dostępu do tego zamówienia' }
    : { kind: 'refused', status: 401, error: 'Brak autoryzacji' }
}
