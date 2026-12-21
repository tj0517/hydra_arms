/**
 * HA-3.17: P24 payment methods in the register request, and what BaseLinker statuses may do to a
 * reservation. Run: npx tsx --test src/lib/shop/__tests__/paymentReservation.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRegisterBody } from '../../p24/registerBody';
import { mapBLReservationStatus } from '../blStatusMap';
import { orderStatusLabel } from '../orderStatus';

const body = buildRegisterBody({
  merchantId: 1, posId: 1, sessionId: 's', amount: 100, currency: 'PLN', description: 'd',
  email: 'test@example.com', urlReturn: 'http://localhost/r', urlStatus: 'http://localhost/s', sign: 'x',
});

test('register request: no traditional transfer (4), no "all methods" (16), no "all except BLIK" (16384)', () => {
  for (const bit of [4, 16, 16384]) assert.equal(body.channel & bit, 0, `bit ${bit}`);
});

test('register request: cards, bank transfers, wallets and BLIK stay', () => {
  for (const bit of [1, 2, 256, 4096, 8192]) assert.equal(body.channel & bit, bit, `bit ${bit}`);
});

test('BaseLinker status of a reservation: cancelled, collected, or no change', () => {
  for (const s of ['Anulowane', ' anulowana ', 'Zwrot']) assert.equal(mapBLReservationStatus(s), 'cancelled', s);
  for (const s of ['Odebrane', 'odebrano', 'Zrealizowane', 'Dostarczone']) assert.equal(mapBLReservationStatus(s), 'delivered', s);
  for (const s of ['', 'Rezerwacja', 'Opłacone', 'Wysłane', 'W realizacji', 'Do odebrania', 'Nieodebrane', 'coś nowego']) {
    assert.equal(mapBLReservationStatus(s), null, s);
  }
});

test('labels: a collected reservation is „Odebrane”, any other delivered order „Dostarczone”', () => {
  assert.equal(orderStatusLabel('reservation', true), 'Rezerwacja');
  assert.equal(orderStatusLabel('delivered', true), 'Odebrane');
  assert.equal(orderStatusLabel('delivered'), 'Dostarczone');
});
