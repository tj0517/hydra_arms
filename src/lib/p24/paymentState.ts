// Pure rules for what the order page says about a payment (HA-3.05) — no server-only
// imports, no side effects, so they can be unit-tested directly.
//
// These rules choose a screen. They never mark an order paid: only the verified P24
// notification does that (src/app/api/shop/payments/p24/notify/route.ts).

/** What the customer is told: confirmed / confirmation on its way / not paid. */
export type PaymentState = 'paid' | 'checking' | 'unpaid'

/** 'unknown' = P24 could not be asked or gave an answer we do not recognise. */
export type LookupResult = 'paid' | 'not_paid' | 'unknown'

/**
 * Reads the answer of GET /transaction/by/sessionId/{sessionId}.
 * Documented `status`: 0 no payment, 1 advance payment, 2 payment made, 3 payment returned;
 * HTTP 404 = the transaction does not exist. P24 does not say whether a missing payment was
 * refused by the bank or given up by the customer.
 */
export function interpretLookup(httpStatus: number, body: unknown): LookupResult {
  if (httpStatus === 404) return 'not_paid'
  if (httpStatus !== 200) return 'unknown'
  const status = (body as { data?: { status?: unknown } } | null)?.data?.status
  switch (status) {
    case 1: case 2: case '1': case '2': return 'paid'
    case 0: case 3: case '0': case '3': return 'not_paid'
    default: return 'unknown'
  }
}

export interface AttemptState {
  /** order_payments.status */
  status: string
  /** P24's answer; only asked for while the attempt is 'registered' */
  lookup?: LookupResult
}

/**
 * State of an order that is still pending_payment. Any sign that money may be on its way —
 * on any attempt — wins over "not paid", so nobody is invited to pay twice.
 */
export function pendingOrderState(attempts: AttemptState[]): 'checking' | 'unpaid' {
  const onItsWay = attempts.some(a =>
    a.status === 'registered' ? a.lookup !== 'not_paid' : a.status === 'claiming' || a.status === 'verified',
  )
  return onItsWay ? 'checking' : 'unpaid'
}
