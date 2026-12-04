/**
 * HA-2.44 — hero slider slide-count rule (decision tj D2 A 2026-12-01: replaces the
 * "Studio accepts 2–3" check; the schema uses this exact function as its validation).
 *
 * Run: npx tsx --test src/lib/shop/__tests__/heroSliderRules.test.ts
 * (also part of `npm run test:unit`).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { heroSlideCountRule } from '../../../sanity/schemas/shop/heroSliderRules';

const slides = (n: number) => Array.from({ length: n }, (_, i) => ({ _key: `s${i}` }));

describe('heroSlideCountRule (HA-2.44)', () => {
  test('rejects 1 slide', () => {
    assert.match(String(heroSlideCountRule(slides(1))), /od 2 do 3 slajdów \(teraz: 1\)/);
  });
  test('accepts 2 slides', () => {
    assert.equal(heroSlideCountRule(slides(2)), true);
  });
  test('accepts 3 slides', () => {
    assert.equal(heroSlideCountRule(slides(3)), true);
  });
  test('rejects 4 slides', () => {
    assert.match(String(heroSlideCountRule(slides(4))), /od 2 do 3 slajdów \(teraz: 4\)/);
  });
  test('rejects an empty or missing list', () => {
    assert.notEqual(heroSlideCountRule([]), true);
    assert.notEqual(heroSlideCountRule(undefined), true);
  });
});
