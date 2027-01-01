import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, isUuid, money, reqEnum, reqInt, reqUuid } from '../../lib/server/http.ts';

test('uuid validation', () => {
  assert.equal(isUuid('a0000000-0000-0000-0000-000000000001'), true);
  assert.equal(isUuid('not-a-uuid'), false);
  assert.equal(isUuid(42), false);
  assert.throws(() => reqUuid('nope', 'id'), ApiError);
});

test('money rounds to centimes and enforces range', () => {
  assert.equal(money(10.005, 'amount'), 10.01);
  assert.equal(money('2500', 'amount'), 2500);
  assert.throws(() => money(-5, 'amount'), ApiError);
  assert.throws(() => money('abc', 'amount'), ApiError);
});

test('reqInt enforces integer bounds', () => {
  assert.equal(reqInt(3, 'qty', 1), 3);
  assert.throws(() => reqInt(0, 'qty', 1), ApiError);
  assert.throws(() => reqInt(1.5, 'qty'), ApiError);
});

test('reqEnum restricts to cashier-confirmed rails (no Card)', () => {
  const methods = ['Cash', 'Orange Money', 'Wave', 'MTN Money'];
  assert.equal(reqEnum('Cash', methods, 'method'), 'Cash');
  assert.equal(reqEnum('Wave', methods, 'method'), 'Wave');
  assert.equal(reqEnum('MTN Money', methods, 'method'), 'MTN Money');
  assert.throws(() => reqEnum('Card', methods, 'method'), ApiError);
});
