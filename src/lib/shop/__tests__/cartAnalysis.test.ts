/**
 * mustPickup() (HA-3.09): pickup_only from the database, flags as the floor.
 * Run: npx tsx --test src/lib/shop/__tests__/cartAnalysis.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCED_NAME, SOURCED_TIMING, analyzeCart, isOwnStock, mustPickup } from '../cartAnalysis';

const clean = { product_type: 'standard', source_warehouse: 'own', requires_license: false, delivery_allowed: true, age_min: 0 };

test('pickup_only = true alone is enough (section 01/02 without flags)', () => {
  assert.equal(mustPickup({ ...clean, pickup_only: true }), true);
  assert.equal(analyzeCart([{ product: { ...clean, pickup_only: true } }]).route, 'pickup');
});

test('no restriction → shippable, with pickup_only = false or without the field (older saved cart)', () => {
  assert.equal(mustPickup({ ...clean, pickup_only: false }), false);
  assert.equal(mustPickup(clean), false);
});

test('every flag still forces pickup, whatever pickup_only says or if it is missing', () => {
  for (const flag of [{ product_type: 'age_restricted' }, { product_type: 'pickup_only' }, { requires_license: true }, { delivery_allowed: false }, { age_min: 18 }]) {
    assert.equal(mustPickup({ ...clean, ...flag }), true, JSON.stringify(flag));
    assert.equal(mustPickup({ ...clean, ...flag, pickup_only: false }), true, JSON.stringify(flag));
  }
});

// ── HA-3.16: the 'own' rule has a name now; the routes are exactly what they were ──────────────

test('isOwnStock: only source_warehouse "own" (any case) is own stock', () => {
  for (const value of ['own', 'OWN', 'Own']) assert.equal(isOwnStock({ source_warehouse: value }), true, value);
  for (const value of ['sharg', 'kolba', '', ' own', 'own ', null]) {
    assert.equal(isOwnStock({ source_warehouse: value }), false, JSON.stringify(value));
  }
  // a cart saved before the field existed has no value at all
  assert.equal(isOwnStock({} as { source_warehouse: string | null }), false);
});

test('routes are unchanged: all own → own; a supplier or unknown warehouse anywhere → sourced; a pickup product → pickup', () => {
  const own = { product: clean };
  const sharg = { product: { ...clean, source_warehouse: 'sharg' } };
  const unknown = { product: { ...clean, source_warehouse: null } };
  const licence = { product: { ...clean, requires_license: true } };

  assert.equal(analyzeCart([own]).route, 'own');
  assert.equal(analyzeCart([own, own]).route, 'own');
  assert.equal(analyzeCart([sharg]).route, 'sourced');
  assert.equal(analyzeCart([unknown]).route, 'sourced'); // prod today: every product
  assert.equal(analyzeCart([own, sharg]).route, 'sourced');
  assert.equal(analyzeCart([own, unknown]).route, 'sourced');
  assert.equal(analyzeCart([]).route, 'sourced');
  for (const cart of [[licence], [own, licence], [sharg, licence]]) assert.equal(analyzeCart(cart).route, 'pickup');
});

test('the cart, the checkout and the product page use the same words for a supplier product', () => {
  const sourced = analyzeCart([{ product: { ...clean, source_warehouse: 'sharg' } }]);
  assert.equal(sourced.label, 'Zamówienie u dostawcy — wysyłka przez Hydra Arms');
  assert.equal(sourced.timing, 'Dłuższy czas realizacji');
  assert.ok(sourced.label.startsWith(SOURCED_NAME));
  assert.equal(sourced.timing, SOURCED_TIMING);
  assert.equal(analyzeCart([{ product: clean }]).label, 'Wysyłka z magazynu własnego');
});
