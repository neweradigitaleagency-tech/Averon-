import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCartByBar } from '../../lib/checkout.ts';

const products = [
  { id: 'p1', barId: 'bar-main' },
  { id: 'p2', barId: 'bar-main' },
  { id: 'p3', barId: 'bar-vip' },
];

test('splitCartByBar groups items by bar in first-seen order', () => {
  const groups = splitCartByBar(
    [
      { productId: 'p1', name: 'Mojito', qty: 2, unitPrice: 6000 },
      { productId: 'p3', name: 'Champagne', qty: 1, unitPrice: 45000 },
      { productId: 'p2', name: 'Beer', qty: 1, unitPrice: 2500 },
    ],
    products,
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0].barId, 'bar-main');
  assert.deepEqual(groups[0].items.map((i) => i.productId), ['p1', 'p2']);
  assert.equal(groups[1].barId, 'bar-vip');
  assert.deepEqual(groups[1].items.map((i) => i.productId), ['p3']);
});

test('splitCartByBar falls back to unknown bar for missing products', () => {
  const groups = splitCartByBar([{ productId: 'gone', name: 'X', qty: 1, unitPrice: 1 }], products);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].barId, 'unknown');
});
