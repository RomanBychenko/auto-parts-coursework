import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogInput, checkTransition, integer, orderInput, total } from '../../src/services/rules.js';

const input = { customerId: 1, items: [{ productId: 2, quantity: 3 }] };
test('The default payment is a single card payment', () => {
  assert.deepEqual(orderInput(input), { customerId: 1, items: [{ product_id: 2, quantity: 3 }],
    payNow: true, method: 'card' });
});
test('Money is calculated exactly', () => {
  assert.equal(total([{ quantity: 3, unit_price: '0.10' }, { quantity: 1, unit_price: '0.01' }]).toFixed(2), '0.31');
});
test('The payment must fit the database precision', () => {
  assert.throws(() => total([{ quantity: 2, unit_price: '9999999999.99' }]), /DECIMAL/);
});
test('Invalid IDs and quantities are rejected', () => {
  for (const v of [-1, 0, '', '1.2', 3.4, 2147483648, false, null, undefined, {}]) {
    assert.throws(() => integer(v, 'id'), /id/);
  }
});
test('Empty or excessively large orders are rejected', () => {
  for (const items of [[], Array(101).fill(input.items[0])]) assert.throws(() => orderInput({ ...input, items }));
});
test('Only one line per product is allowed', () => {
  assert.throws(() => orderInput({ ...input, items: [...input.items, ...input.items] }), /Дубль/);
});
test('Payment type and flag are validated', () => {
  assert.throws(() => orderInput({ ...input, method: 'unknown' }));
  assert.throws(() => orderInput({ ...input, payNow: 'false' }));
});
test('Order transitions enforce final states', () => {
  for (const [from, to] of [['pending','confirmed'], ['confirmed','completed'], ['pending','cancelled'],
    ['confirmed','cancelled']]) assert.doesNotThrow(() => checkTransition(from, to));
  for (const state of ['pending', 'completed', 'cancelled']) {
    assert.throws(() => checkTransition(state, 'completed'));
  }
  assert.throws(() => checkTransition('pending', 'unknown'));
});
test('Pagination, sort and stock filter have strict bounds', () => {
  for (const options of [{ limit: '101' }, { page: '0' }, { sort: 'bad' }, { direction: 'bad' },
    { inStock: '1' }, { minPrice: '-1' }, { maxPrice: '1.234' }, { minPrice: '5', maxPrice: '4' }]) {
    assert.throws(() => catalogInput(options));
  }
});
test('Search trims text and rejects blank terms', () => {
  assert.equal(catalogInput({ q: '  FL  ' }, true).q, 'FL');
  assert.throws(() => catalogInput({ q: '  ' }, true));
});
