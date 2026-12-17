import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseNotifyBody, verifyNotifySign } from '@/lib/p24'
import { decideNotifyIp } from '@/lib/p24/notifyIp'
import { getClientIp } from '@/lib/rateLimit'
import { confirmPayment } from '@/lib/shop/confirmPayment'
import { markOrderPaid } from '@/lib/shop/markOrderPaid'

// Vercel function max duration.  The stale-claim threshold in p24_claim_for_verify
// is set to maxDuration + 5 s (20 s total) so a crashed/killed handler releases
// the 'claiming' lock automatically on the next P24 retry.
export const maxDuration = 15

export async function POST(req: NextRequest) {
  // 0. IP allowlist (HA-2.20) — an extra layer IN FRONT of the CRC check below,
  //    never a replacement for it.  Runs before body parsing, signature
  //    verification and any DB access, so a rejected call touches nothing.
  //
  //    Trust assumption: the client IP comes from `x-forwarded-for`, which on
  //    Vercel is set by the platform itself.  Vercel's request-headers docs state
  //    it "currently overwrite[s] the X-Forwarded-For header and do not forward
  //    external IPs. This restriction is in place to prevent IP spoofing", so a
  //    value a caller sets cannot reach this handler in production.  That
  //    guarantee is Vercel-specific: behind any other proxy (or on a local dev
  //    server) the header is caller-controlled, which is exactly why the CRC
  //    signature check in §2 remains the authoritative gate.
  const ipDecision = decideNotifyIp({ clientIp: getClientIp(req) })
  if (!ipDecision.allowed) {
    // Log the IP and the reason only — never the body, signature or keys.
    console.warn(`[p24/notify] rejected ip=${getClientIp(req)} reason=${ipDecision.reason}`)
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  // 1. Validate body schema
  const body = parseNotifyBody(raw)
  if (!body) {
    return NextResponse.json({ error: 'Invalid notification body' }, { status: 400 })
  }

  // 2. Verify CRC signature (constant-time); assertCrcKeySet() throws if key empty → 500
  if (!verifyNotifySign(body)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const supabase = createAdminClient()

  // 3. Find the payment attempt by sessionId
  const { data: attempt, error: attemptErr } = await supabase
    .from('order_payments')
    .select('id, order_id, p24_session_id, amount_grosz, currency, status')
    .eq('p24_session_id', body.sessionId)
    .single()

  if (attemptErr || !attempt) {
    return NextResponse.json({ error: 'Unknown sessionId' }, { status: 404 })
  }

  // 4. Idempotency for terminal states.
  //    'duplicate_rejected' — already handled, no-op
  //    'verified'           — attempt paid; call markOrderPaid again (idempotent) to recover
  //                           if a previous markOrderPaid failed after verify succeeded
  //    'claiming'           — falls through to the claim function below (§5–9)
  if (attempt.status === 'duplicate_rejected') {
    return NextResponse.json({ ok: true })
  }
  if (attempt.status === 'verified') {
    // Recovery path: attempt verified but order may still be pending_payment if
    // markOrderPaid failed last time.  Calling again is idempotent.
    try {
      await markOrderPaid(attempt.order_id)
    } catch (paidErr) {
      console.error('[p24/notify] markOrderPaid failed in recovery path:', paidErr)
      return NextResponse.json({ error: 'Failed to mark order paid' }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }
  // 'registered' or 'claiming' falls through

  // 5–9. Amount and currency check → claim → P24 verify → verified → order paid.
  //    Shared with the early confirmation (HA-3.05); see confirmPayment.ts.
  //    Every 5xx makes P24 send the notification again.
  const outcome = await confirmPayment(attempt, body, { source: 'p24/notify' })
  switch (outcome) {
    case 'paid':
    case 'duplicate_rejected':
      return NextResponse.json({ ok: true })
    case 'amount_mismatch':
      return NextResponse.json({ error: 'Amount mismatch' }, { status: 422 })
    case 'currency_mismatch':
      return NextResponse.json({ error: 'Currency mismatch' }, { status: 422 })
    case 'not_found':
      return NextResponse.json({ error: 'Unknown sessionId' }, { status: 404 })
    case 'in_progress':
      return NextResponse.json({ error: 'In progress' }, { status: 503 })
    case 'verify_error':
      return NextResponse.json({ error: 'Verification error' }, { status: 502 })
    case 'verify_refused':
      return NextResponse.json({ error: 'Verification failed' }, { status: 502 })
    case 'claim_failed':
      return NextResponse.json({ error: 'Claim failed' }, { status: 500 })
    case 'record_failed':
      return NextResponse.json({ error: 'Failed to record verification' }, { status: 500 })
    case 'not_claiming':
      return NextResponse.json({ error: 'Unexpected attempt state' }, { status: 500 })
    case 'mark_paid_failed':
      // The retry hits the 'verified' recovery path in §4, which calls markOrderPaid again.
      return NextResponse.json({ error: 'Failed to mark order paid' }, { status: 500 })
  }
}
