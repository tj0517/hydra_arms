/**
 * Unit tests for the payment-state rules (HA-3.05) — pure module, no server or database.
 * CI runs P24 in mock mode, so the answers of the real P24 lookup are covered here.
 */
import { test, expect } from '@playwright/test'
import { earlierAttemptsVerdict, mayConfirmEarly, interpretLookup, pendingOrderState, readLookup } from '../../../src/lib/p24/paymentState'
import { parseMockScenario } from '../../../src/lib/p24/mockSession'

const answer = (status: unknown) => ({ data: { status }, responseCode: 0 })

test.describe('interpretLookup — documented P24 statuses', () => {
  for (const [status, expected] of [[0, 'not_paid'], [1, 'paid'], [2, 'paid'], [3, 'not_paid'], ['1', 'paid'], ['0', 'not_paid']] as const) {
    test(`status ${JSON.stringify(status)} → ${expected}`, () => {
      expect(interpretLookup(200, answer(status))).toBe(expected)
    })
  }
  test('404 → not_paid (P24 has no such transaction)', () => {
    expect(interpretLookup(404, { error: 'Transaction not found', code: 404 })).toBe('not_paid')
  })
  test('anything unclear is unknown, never "not paid"', () => {
    for (const status of [null, undefined, '', 4, -1, true, {}]) expect(interpretLookup(200, answer(status))).toBe('unknown')
    for (const body of [null, undefined, 'x', {}, { data: null }]) expect(interpretLookup(200, body)).toBe('unknown')
    for (const http of [400, 401, 429, 500, 503]) expect(interpretLookup(http, answer(0))).toBe('unknown')
  })
})

test.describe('pendingOrderState', () => {
  test('P24 says paid but no notification yet → checking', () => {
    expect(pendingOrderState([{ status: 'registered', lookup: 'paid' }])).toBe('checking')
  })
  test('P24 did not answer → checking (no second payment offered)', () => {
    expect(pendingOrderState([{ status: 'registered', lookup: 'unknown' }])).toBe('checking')
    expect(pendingOrderState([{ status: 'registered' }])).toBe('checking')
  })
  test('notification being verified, or verified but order not updated yet → checking', () => {
    expect(pendingOrderState([{ status: 'claiming' }])).toBe('checking')
    expect(pendingOrderState([{ status: 'verified' }])).toBe('checking')
  })
  test('older attempt paid, newest abandoned → checking', () => {
    expect(pendingOrderState([{ status: 'registered', lookup: 'not_paid' }, { status: 'registered', lookup: 'paid' }])).toBe('checking')
  })
  test('no payment on any attempt, or no attempt at all → unpaid', () => {
    expect(pendingOrderState([{ status: 'registered', lookup: 'not_paid' }, { status: 'registered', lookup: 'not_paid' }])).toBe('unpaid')
    expect(pendingOrderState([])).toBe('unpaid')
  })
})

test.describe('earlierAttemptsVerdict — may a new payment start (HA-3.17)', () => {
  const none = { status: 'registered', lookup: 'not_paid' } as const
  test('no attempt, or P24 knows of no payment on any → yes', () => {
    expect(earlierAttemptsVerdict([])).toBe('none_paid')
    expect(earlierAttemptsVerdict([none, none])).toBe('none_paid')
  })
  test('money on any attempt, not only the newest → paid', () => {
    expect(earlierAttemptsVerdict([none, { status: 'registered', lookup: 'paid' }])).toBe('paid')
    expect(earlierAttemptsVerdict([none, { status: 'claiming', lookup: 'unknown' }])).toBe('paid')
    expect(earlierAttemptsVerdict([{ status: 'verified' }])).toBe('paid')
  })
  test('one unclear answer → no new payment', () => {
    expect(earlierAttemptsVerdict([none, { status: 'registered', lookup: 'unknown' }])).toBe('unclear')
    expect(earlierAttemptsVerdict([none, { status: 'duplicate_rejected', lookup: 'paid' }])).toBe('unclear')
  })
})

test.describe('readLookup — the transaction handed to verify', () => {
  const data = { status: 1, sessionId: 's1', orderId: 4303995054, amount: 2151, currency: 'PLN', clientEmail: 'x@example.com' }
  test('paid and complete → only order id, amount and currency', () => {
    expect(readLookup(200, { data }, 's1')).toEqual({ result: 'paid', payment: { orderId: 4303995054, amount: 2151, currency: 'PLN' } })
  })
  test('incomplete, malformed or about another session → paid, but nothing to verify', () => {
    for (const over of [
      { sessionId: 's2' }, { sessionId: undefined }, { orderId: 0 }, { orderId: '4303995054' }, { orderId: 1.5 }, { orderId: null },
      { amount: 0 }, { amount: -1 }, { amount: '2151' }, { amount: 21.51 }, { currency: '' }, { currency: undefined },
    ]) expect(readLookup(200, { data: { ...data, ...over } }, 's1')).toEqual({ result: 'paid', payment: null })
  })
  test('not paid, returned or unclear → never a payment', () => {
    for (const status of [0, 3, null]) expect(readLookup(200, { data: { ...data, status } }, 's1').payment).toBeNull()
    expect(readLookup(500, { data }, 's1')).toEqual({ result: 'unknown', payment: null })
  })
})

test.describe('mayConfirmEarly — how often verify may be called for one attempt', () => {
  const now = Date.parse('2026-12-17T12:00:00Z')
  const ago = (s: number) => new Date(now - s * 1000).toISOString()
  test('registered: first time yes, then at most once a minute', () => {
    expect(mayConfirmEarly({ status: 'registered', claimed_at: null }, now)).toBe(true)
    expect(mayConfirmEarly({ status: 'registered', claimed_at: ago(5) }, now)).toBe(false)
    expect(mayConfirmEarly({ status: 'registered', claimed_at: ago(59) }, now)).toBe(false)
    expect(mayConfirmEarly({ status: 'registered', claimed_at: ago(61) }, now)).toBe(true)
  })
  test('claiming: only when the claim was abandoned', () => {
    expect(mayConfirmEarly({ status: 'claiming', claimed_at: ago(5) }, now)).toBe(false)
    expect(mayConfirmEarly({ status: 'claiming', claimed_at: ago(61) }, now)).toBe(true)
  })
  test('finished attempts and unreadable dates: never', () => {
    for (const status of ['verified', 'duplicate_rejected', 'x']) expect(mayConfirmEarly({ status, claimed_at: null }, now)).toBe(false)
    expect(mayConfirmEarly({ status: 'registered', claimed_at: 'x' }, now)).toBe(false)
  })
})

test('mock scenario: a plain session id has none', () => {
  expect(parseMockScenario('0f8fad5b-d9cb-469f-a165-70867728950e')).toBeNull()
})
