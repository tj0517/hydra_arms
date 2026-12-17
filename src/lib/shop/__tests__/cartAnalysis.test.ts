/**
 * mustPickup() (HA-3.09): pickup_only from the database, flags as the floor.
 * Run: npx tsx --test src/lib/shop/__tests__/cartAnalysis.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCart, mustPickup } from '../cartAnalysis';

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
