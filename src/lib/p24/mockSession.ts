// Test scenarios for P24 in mock mode (HA-3.05) — pure module, unit-testable.
//
// A test appends a scenario to order_payments.p24_session_id in the local database:
//   <uuid>#orderId=1&amount=2151&currency=PLN&verify=refuse
// Read only when P24_MODE=mock. Real session ids are plain UUIDs, and no request can set one.

export interface MockScenario {
  /** What the lookup reports as paid */
  orderId: number
  amount: number
  currency: string
  /** How P24 verify answers; 'slow' = accepts after 2 s */
  verify: 'ok' | 'refuse' | 'timeout' | 'slow'
  /** 'unknown' = P24 cannot be asked; default: the payment is there */
  lookup: 'paid' | 'unknown'
}

export function parseMockScenario(sessionId: string): MockScenario | null {
  const at = sessionId.indexOf('#')
  if (at < 0) return null
  const q = new URLSearchParams(sessionId.slice(at + 1))
  const verify = q.get('verify')
  return {
    orderId: Number(q.get('orderId')),
    amount: Number(q.get('amount')),
    currency: q.get('currency') ?? '',
    verify: verify === 'refuse' || verify === 'timeout' || verify === 'slow' ? verify : 'ok',
    lookup: q.get('lookup') === 'unknown' ? 'unknown' : 'paid',
  }
}
