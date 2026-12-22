// Pure rules for what the order page says about a payment (HA-3.05) — no server-only
// imports, no side effects, so they can be unit-tested directly.
//
// These rules choose a screen and say when the server may try to confirm a payment itself. They
// never mark an order paid: only a successful P24 verify does (src/lib/shop/confirmPayment.ts).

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

/** The parts of P24's answer that verify needs. */
export interface LookupPayment {
  orderId: number
  amount: number
  currency: string
}

export interface Lookup {
  result: LookupResult
  /** Set only when the result is 'paid' and P24 named the transaction completely. */
  payment: LookupPayment | null
}

/** interpretLookup + the transaction itself. Anything incomplete or about another session → no payment. */
export function readLookup(httpStatus: number, body: unknown, sessionId: string): Lookup {
  const result = interpretLookup(httpStatus, body)
  if (result !== 'paid') return { result, payment: null }
  const d = (body as { data: Record<string, unknown> }).data
  const { orderId, amount, currency } = d
  if (
    d.sessionId !== sessionId ||
    typeof orderId !== 'number' || !Number.isSafeInteger(orderId) || orderId <= 0 ||
    typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 ||
    typeof currency !== 'string' || !currency
  ) return { result, payment: null }
  return { result, payment: { orderId, amount, currency } }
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

/** Before a new payment: money found on an earlier attempt / P24 gave no clear answer / nothing paid. */
export type EarlierAttempts = 'paid' | 'unclear' | 'none_paid'

/**
 * May a new payment start (HA-3.17)? Only when every earlier attempt is known to be unpaid.
 * A 'duplicate_rejected' attempt will never confirm the order, so money on it is 'unclear', not
 * 'paid': the customer must not pay again, and the shop has to look at it.
 */
export function earlierAttemptsVerdict(attempts: AttemptState[]): EarlierAttempts {
  if (attempts.some(a =>
    a.status === 'verified' || a.status === 'claiming' || (a.status === 'registered' && a.lookup === 'paid'),
  )) return 'paid'
  return attempts.every(a => a.lookup === 'not_paid') ? 'none_paid' : 'unclear'
}

/** Pause between two verify calls the server makes on its own for one attempt. */
const EARLY_CONFIRM_COOLDOWN_MS = 60_000

/**
 * May the server call verify for this attempt without a notification? `claimed_at` is the time of
 * the last verify (it survives a released claim), so the limit holds across server instances.
 * A 'claiming' attempt that old belongs to a handler that died (the database calls it stale after 20 s).
 */
export function mayConfirmEarly(a: { status: string; claimed_at: string | null }, now: number): boolean {
  if (a.status !== 'registered' && a.status !== 'claiming') return false
  if (a.claimed_at === null) return true
  return now - Date.parse(a.claimed_at) >= EARLY_CONFIRM_COOLDOWN_MS
}
