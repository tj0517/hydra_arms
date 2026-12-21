/**
 * Checkout contact and address rules (HA-3.16) — one set for the browser and for
 * POST /api/shop/checkout, plus the per-product quantity limit of the cart.
 * Run: npx tsx --test src/lib/shop/__tests__/checkoutValidation.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHIPPING_FIELD_MAX, SHIPPING_FIELDS, normalizeShipping, requiredMessage, validateShipping } from '../checkoutValidation';
import { MAX_QTY_PER_ITEM, QTY_LIMIT_NOTE, maxCartQuantity, quantityLimitMessage } from '../cartLimits';

const valid = {
  firstName: 'Jan', lastName: 'Kowalski', email: 'jan@example.com', phone: '600 700 800',
  street: 'Testowa 1', city: 'Kraków', zip: '30-001',
};
const errors = (over: Record<string, string>, pickup = false) =>
  validateShipping(normalizeShipping({ ...valid, ...over })!, { pickup });

test('valid data passes, for delivery and for pickup', () => {
  assert.deepEqual(errors({}), []);
  assert.deepEqual(errors({}, true), []);
});

test('normalizeShipping trims, keeps the seven known fields only and refuses anything that is not text', () => {
  assert.deepEqual(
    normalizeShipping({ ...valid, firstName: '  Jan\t', city: ' Kraków ', extra: 'x', __proto__: { admin: true } }),
    valid,
  );
  assert.deepEqual(normalizeShipping({}), { firstName: '', lastName: '', email: '', phone: '', street: '', city: '', zip: '' });
  for (const bad of [null, undefined, 'text', 5, [], { firstName: 5 }, { city: ['Kraków'] }, { zip: {} }]) {
    assert.equal(normalizeShipping(bad), null, JSON.stringify(bad));
  }
  // a field sent as null is a field not filled in — the rules below then ask for it
  assert.equal(normalizeShipping({ ...valid, city: null })?.city, '');
});

test('whitespace-only first name, last name, street and city are empty', () => {
  assert.deepEqual(errors({ firstName: '   ', lastName: '\t', street: ' \n ', city: '  ' }), [
    { field: 'firstName', message: 'Podaj imię' },
    { field: 'lastName', message: 'Podaj nazwisko' },
    { field: 'street', message: 'Podaj ulicę i numer' },
    { field: 'city', message: 'Podaj miasto' },
  ]);
});

test('an empty required field gets the one required message — the form and the server say the same', () => {
  const empty = { firstName: '', lastName: '', email: '', phone: '', street: '', city: '', zip: '' };
  assert.deepEqual(errors(empty), [
    { field: 'firstName', message: 'Podaj imię' },
    { field: 'lastName', message: 'Podaj nazwisko' },
    { field: 'email', message: 'Podaj adres email' },
    { field: 'phone', message: 'Podaj numer telefonu — przewoźnik wysyła na niego powiadomienia' },
    { field: 'street', message: 'Podaj ulicę i numer' },
    { field: 'city', message: 'Podaj miasto' },
    { field: 'zip', message: 'Podaj kod pocztowy' },
  ]);
  for (const { field, message } of errors(empty)) assert.ok(message.startsWith(requiredMessage(field)), field);
  // pickup: only the contact fields without the phone are required
  assert.deepEqual(errors(empty, true).map(e => e.field), ['firstName', 'lastName', 'email']);
});

test('errors come in the order of the form, so the first one is the first on screen', () => {
  const found = errors({ firstName: '', lastName: '', email: '', phone: '', street: '', city: '', zip: '' }).map(e => e.field);
  assert.deepEqual(found, [...SHIPPING_FIELDS]);
});

test('postcode 30001 and phone abc are refused with their own messages', () => {
  assert.deepEqual(errors({ zip: '30001', phone: 'abc' }), [
    { field: 'phone', message: 'Podaj numer telefonu — przewoźnik wysyła na niego powiadomienia' },
    { field: 'zip', message: 'Nieprawidłowy kod pocztowy (format: 00-000)' },
  ]);
  for (const zip of ['30-0011', '3-0001', 'ab-cde', '30 001', '']) assert.equal(errors({ zip })[0]?.field, 'zip', zip);
  for (const phone of ['600700800', '+48 600 700 800', '600-700-800']) assert.deepEqual(errors({ phone }), [], phone);
});

test('each field has a length limit; exactly the limit passes, one more does not', () => {
  const samples: Record<string, (n: number) => string> = {
    firstName: n => 'a'.repeat(n),
    lastName: n => 'b'.repeat(n),
    street: n => 'c'.repeat(n),
    city: n => 'd'.repeat(n),
    email: n => `${'e'.repeat(n - '@example.com'.length)}@example.com`,
  };
  const names: Record<string, string> = { firstName: 'Imię', lastName: 'Nazwisko', street: 'Ulica i numer', city: 'Miasto', email: 'Email' };
  for (const [field, make] of Object.entries(samples)) {
    const max = SHIPPING_FIELD_MAX[field as keyof typeof SHIPPING_FIELD_MAX];
    assert.deepEqual(errors({ [field]: make(max) }), [], `${field} at ${max}`);
    assert.deepEqual(errors({ [field]: make(max + 1) }), [{ field, message: `${names[field]}: najwyżej ${max} znaków` }]);
    assert.equal(errors({ [field]: make(201) })[0]?.field, field);
  }
  // first + last name fit BaseLinker's 156-character full name with the space between them
  assert.ok(SHIPPING_FIELD_MAX.firstName + 1 + SHIPPING_FIELD_MAX.lastName <= 156);
});

test('pickup: no address and no phone needed, but what is sent is still limited', () => {
  assert.deepEqual(errors({ phone: '', street: '', city: '', zip: '' }, true), []);
  assert.deepEqual(errors({ firstName: ' ' }, true), [{ field: 'firstName', message: 'Podaj imię' }]);
  assert.deepEqual(errors({ street: 'x'.repeat(151), phone: '1'.repeat(21) }, true).map(e => e.field), ['phone', 'street']);
});

test('quantity limit: 20 per product, never above the stock; the message names the product', () => {
  assert.equal(MAX_QTY_PER_ITEM, 20);
  assert.equal(maxCartQuantity(45), 20);
  assert.equal(maxCartQuantity(18), 18);
  assert.equal(maxCartQuantity(0), 0);
  assert.equal(maxCartQuantity(-3), 0);
  assert.equal(QTY_LIMIT_NOTE, 'Maks. 20 szt. jednego produktu');
  assert.equal(quantityLimitMessage('Plecak 40L'), 'Produkt "Plecak 40L": maksymalnie 20 szt. w jednym zamówieniu');
});
