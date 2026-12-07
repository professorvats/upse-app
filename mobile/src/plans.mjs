const prices = { MONTHLY: { period: 'P1M', amount: 599 }, ANNUAL: { period: 'P1Y', amount: 2399 } };

export function matchesPlan(pkg) {
  const expected = prices[pkg?.packageType];
  const product = pkg?.product;
  return Boolean(expected && product && product.currencyCode === 'INR' &&
    product.price === expected.amount && product.subscriptionPeriod === expected.period);
}
