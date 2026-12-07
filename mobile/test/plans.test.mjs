import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesPlan } from '../src/plans.mjs';

test('only offers the configured INR price and billing interval', () => {
  const monthly = { packageType: 'MONTHLY', product: { currencyCode: 'INR', price: 599, subscriptionPeriod: 'P1M' } };
  const annual = { packageType: 'ANNUAL', product: { currencyCode: 'INR', price: 2399, subscriptionPeriod: 'P1Y' } };
  assert.equal(matchesPlan(monthly), true);
  assert.equal(matchesPlan(annual), true);
  for (const changes of [{ currencyCode: 'USD' }, { price: 2399 }, { subscriptionPeriod: 'P1W' }]) {
    assert.equal(matchesPlan({ ...monthly, product: { ...monthly.product, ...changes } }), false);
  }
  assert.equal(matchesPlan(null), false);
});
