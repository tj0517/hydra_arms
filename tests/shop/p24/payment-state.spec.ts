/**
 * Unit tests for the payment-state rules (HA-3.05) — pure module, no server or database.
 * CI runs P24 in mock mode, so the answers of the real P24 lookup are covered here.
 */
import { test, expect } from '@playwright/test'
import { interpretLookup, pendingOrderState } from '../../../src/lib/p24/paymentState'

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
