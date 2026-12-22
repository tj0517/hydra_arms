import 'server-only'
import { timingSafeEqual } from 'crypto'
import { getP24Mode, assertCrcKeySet } from './mode'
import { parseMockScenario } from './mockSession'
import { readLookup, type Lookup } from './paymentState'
import { buildRegisterBody } from './registerBody'
export type { P24Mode } from './mode'
export { getP24Mode }
import {
  signRegister as _signRegister,
  signVerify as _signVerify,
  signNotification as _signNotification,
} from './sign'

// ── Sign helpers ────────────────────────────────────────────

/** register sign: {"sessionId","merchantId","amount","currency","crc"} */
export function signRegister(sessionId: string, merchantId: number, amount: number, currency: string): string {
  return _signRegister(sessionId, merchantId, amount, currency, assertCrcKeySet())
}

/** verify sign: {"sessionId","orderId","amount","currency","crc"} */
export function signVerify(sessionId: string, orderId: number, amount: number, currency: string): string {
  return _signVerify(sessionId, orderId, amount, currency, assertCrcKeySet())
}

/**
 * notification sign:
 * {"merchantId","posId","sessionId","amount","originAmount","currency","orderId","methodId","statement","crc"}
 */
export function signNotification(
  merchantId: number, posId: number, sessionId: string,
  amount: number, originAmount: number, currency: string,
  orderId: number, methodId: number, statement: string,
): string {
  return _signNotification(merchantId, posId, sessionId, amount, originAmount, currency, orderId, methodId, statement, assertCrcKeySet())
}

/** Constant-time comparison of two hex sign strings. */
export function signsEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex')
    const bb = Buffer.from(b, 'hex')
    if (ba.length === 0 || ba.length !== bb.length) return false
    return timingSafeEqual(ba, bb)
  } catch {
    return false
  }
}

// ── P24 notification body ────────────────────────────────────

export interface P24NotifyBody {
  merchantId: number
  posId: number
  sessionId: string
  amount: number
  originAmount: number
  currency: string
  orderId: number
  methodId: number
  statement: string
  sign: string
}

/** Validate and parse notification body. Returns null if invalid. */
export function parseNotifyBody(raw: unknown): P24NotifyBody | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  if (
    typeof b.merchantId !== 'number' || !Number.isInteger(b.merchantId) ||
    typeof b.posId !== 'number'       || !Number.isInteger(b.posId) ||
    typeof b.sessionId !== 'string'   || !b.sessionId ||
    typeof b.amount !== 'number'      || !Number.isInteger(b.amount) || b.amount <= 0 ||
    typeof b.originAmount !== 'number'|| !Number.isInteger(b.originAmount) || b.originAmount <= 0 ||
    typeof b.currency !== 'string'    || !b.currency ||
    typeof b.orderId !== 'number'     || !Number.isInteger(b.orderId) ||
    typeof b.methodId !== 'number'    || !Number.isInteger(b.methodId) ||
    typeof b.statement !== 'string'   ||
    typeof b.sign !== 'string'        || !b.sign
  ) return null
  return {
    merchantId: b.merchantId as number,
    posId: b.posId as number,
    sessionId: b.sessionId as string,
    amount: b.amount as number,
    originAmount: b.originAmount as number,
    currency: b.currency as string,
    orderId: b.orderId as number,
    methodId: b.methodId as number,
    statement: b.statement as string,
    sign: b.sign as string,
  }
}

export function verifyNotifySign(body: P24NotifyBody): boolean {
  const expected = signNotification(
    body.merchantId, body.posId, body.sessionId,
    body.amount, body.originAmount, body.currency,
    body.orderId, body.methodId, body.statement,
  )
  return signsEqual(expected, body.sign)
}

// ── P24 API calls ────────────────────────────────────────────

function p24BaseUrl(): string {
  return getP24Mode() === 'production'
    ? 'https://secure.przelewy24.pl/api/v1'
    : 'https://sandbox.przelewy24.pl/api/v1'
}

function p24BasicAuth(): string {
  const posId = process.env.P24_POS_ID ?? ''
  const apiKey = process.env.P24_API_KEY ?? ''
  return 'Basic ' + Buffer.from(`${posId}:${apiKey}`).toString('base64')
}

export interface RegisterParams {
  orderId: string          // our order UUID → used as sessionId
  amountGrosze: number     // integer, in grosz
  currency?: string        // default PLN
  description: string
  email: string
  urlReturn: string        // where P24 sends the user back
  urlStatus: string        // our notify webhook URL
}

/** Register a transaction with P24. Returns the token used for the redirect URL. */
export async function registerTransaction(params: RegisterParams): Promise<string> {
  const mode = getP24Mode()
  if (mode === 'disabled') throw new Error('Payments not configured')
  if (mode === 'mock') {
    // Mock: return a deterministic fake token (order UUID prefix)
    return `mock-${params.orderId.slice(0, 8)}`
  }

  const merchantId = parseInt(process.env.P24_MERCHANT_ID || '0', 10)
  const posId = parseInt(process.env.P24_POS_ID || '0', 10)
  const currency = params.currency ?? 'PLN'

  const body = buildRegisterBody({
    merchantId,
    posId,
    sessionId: params.orderId,
    amount: params.amountGrosze,
    currency,
    description: params.description,
    email: params.email,
    urlReturn: params.urlReturn,
    urlStatus: params.urlStatus,
    sign: signRegister(params.orderId, merchantId, params.amountGrosze, currency),
  })

  const res = await fetch(`${p24BaseUrl()}/transaction/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': p24BasicAuth(),
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    // The message is logged; P24 may quote the return URL, which carries the order token.
    const text = (await res.text().catch(() => '')).replace(/\d+\.[0-9a-f]{64}/g, '[token]')
    throw new Error(`P24 register failed: ${res.status} ${text}`)
  }

  const data = await res.json() as { data?: { token?: string } }
  const token = data?.data?.token
  if (!token) throw new Error('P24 register: missing token in response')
  return token
}

/** Redirect URL for a given P24 token. */
export function p24PaymentUrl(token: string): string {
  const mode = getP24Mode()
  const base = mode === 'production'
    ? 'https://secure.przelewy24.pl'
    : 'https://sandbox.przelewy24.pl'
  return `${base}/trnRequest/${token}`
}

/** Verify a transaction with P24. Returns true on success; throws on timeout when one is given. */
export async function verifyTransaction(
  sessionId: string, orderId: number, amount: number, currency: string, timeoutMs?: number,
): Promise<boolean> {
  const mode = getP24Mode()
  if (mode === 'disabled') throw new Error('Payments not configured')
  if (mode === 'mock') {
    const verify = parseMockScenario(sessionId)?.verify
    if (verify === 'timeout') throw new Error('mock verify timeout')
    if (verify === 'slow') await new Promise(r => setTimeout(r, 2000))
    return verify !== 'refuse'
  }

  const merchantId = parseInt(process.env.P24_MERCHANT_ID || '0', 10)
  const posId = parseInt(process.env.P24_POS_ID || '0', 10)

  const body = {
    merchantId,
    posId,
    sessionId,
    amount,
    currency,
    orderId,
    sign: signVerify(sessionId, orderId, amount, currency),
  }

  const res = await fetch(`${p24BaseUrl()}/transaction/verify`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': p24BasicAuth(),
    },
    body: JSON.stringify(body),
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
  })

  return res.ok
}

/**
 * Ask P24 whether a payment was made for this sessionId (HA-3.05). Read-only: it picks the screen
 * the customer sees and may start the early confirmation, but by itself never marks an order paid —
 * that takes a successful P24 verify (confirmPayment.ts).
 * Never throws — anything that is not a clear answer is 'unknown'.
 */
export async function lookupTransaction(sessionId: string): Promise<Lookup> {
  const mode = getP24Mode()
  // Disabled: there is no gateway the customer could have paid through.
  if (mode === 'disabled') return { result: 'not_paid', payment: null }
  if (mode === 'mock') {
    // Paying in mock mode calls notify synchronously, so an attempt still 'registered' was not
    // paid — unless a test says otherwise.
    const scenario = parseMockScenario(sessionId)
    if (scenario?.lookup === 'unknown') return { result: 'unknown', payment: null }
    return readLookup(200, { data: scenario ? { ...scenario, sessionId, status: 1 } : { status: 0 } }, sessionId)
  }

  try {
    const res = await fetch(`${p24BaseUrl()}/transaction/by/sessionId/${encodeURIComponent(sessionId)}`, {
      headers: { 'Authorization': p24BasicAuth() },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    })
    // The body holds the payer's personal data — never log it or pass on the rest of it.
    const lookup = readLookup(res.status, await res.json().catch(() => null), sessionId)
    if (lookup.result === 'unknown') console.warn(`[p24/lookup] no clear answer: http=${res.status}`)
    return lookup
  } catch (err) {
    console.warn(`[p24/lookup] request failed: ${err instanceof Error ? err.name : 'unknown error'}`)
    return { result: 'unknown', payment: null }
  }
}
