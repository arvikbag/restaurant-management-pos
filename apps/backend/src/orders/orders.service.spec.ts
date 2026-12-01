import { calculateOrderTotals } from './orders.service';

describe('calculateOrderTotals', () => {
  it('calculates taxable amount, tax, and total accurately', () => {
    const res = calculateOrderTotals(1000, 100, 5);
    expect(res).toEqual({
      taxable: 900,
      taxAmount: 45,
      totalAmount: 945,
    });
  });

  it('clamps discount to subtotal so total never goes negative', () => {
    const res = calculateOrderTotals(500, 800, 5);
    expect(res).toEqual({
      taxable: 0,
      taxAmount: 0,
      totalAmount: 0,
    });
  });
});
