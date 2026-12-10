import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBillingItems } from '../src/lib/billing-input.ts';

const example = { designation: 'Diagnostic', description: 'Portillon', quantity: 1, unit: 'forfait', unitPrice: 85, tvaRate: 0 };

test('valid commercial line accepted', () => {
  const result = parseBillingItems([example]);
  assert.equal(result.ok, true);
  assert.equal(result.items[0].unitPrice, 85);
});

test('negative or non finite amounts, invalid item collections rejected', () => {
  const invalid = [
    [], null, {}, Array(151).fill(example),
    [{ ...example, designation: '' }],
    [{ ...example, quantity: -1 }],
    [{ ...example, unitPrice: -100 }],
    [{ ...example, unitPrice: 'NaN' }],
    [{ ...example, tvaRate: 140 }],
  ];
  for (const entry of invalid) assert.equal(parseBillingItems(entry).ok, false);
});

test('typed discount accepted with a positive matching base', () => {
  const result = parseBillingItems([example, { ...example, designation: 'Déplacement offert', lineType: 'discount', unitPrice: -30 }]);
  assert.equal(result.ok, true);
  assert.equal(result.items[1].lineType, 'discount');
  assert.equal(result.items[1].unitPrice, -30);
  assert.equal(result.items[0].lineType, 'service');
});

test('discount sign, type and taxable balance are enforced', () => {
  const discount = { ...example, lineType: 'discount', unitPrice: -30 };
  for (const items of [
    [example, { ...discount, lineType: 'travel' }],
    [example, { ...discount, lineType: 'unknown' }],
    [example, { ...discount, unitPrice: 30 }],
    [example, { ...discount, unitPrice: 0 }],
    [example, { ...discount, unitPrice: -86 }],
    [example, { ...discount, tvaRate: 20 }],
    [discount],
  ]) assert.equal(parseBillingItems(items).ok, false);
  assert.equal(parseBillingItems([example, { ...discount, tvaRate: 20 }], true).ok, true);
  assert.equal(parseBillingItems([example, { ...discount, unitPrice: -85 }]).ok, true);
});
