import { describe, expect, it } from 'vitest';
import { decimalCommaLines, pointAmountRefusal } from './decimalComma';

const isDecimal = (value: string, usesDecimalComma = false) =>
  decimalCommaLines(
    `2026-12-01 Lunch\n    Assets:Bank  ${value}`,
    usesDecimalComma
  ).length === 1;

describe('decimalCommaLines', () => {
  it.each(['87,75 USD', '1.234,50 USD', '-0,5 USD', '5 USD = 12,50 USD'])(
    'finds the decimal comma in %s whatever the journal sets',
    (value) => {
      expect(isDecimal(value)).toBe(true);
      expect(isDecimal(value, true)).toBe(true);
    }
  );

  it.each(['7,025 Kirt', '87,701.406 Kirt', '1,234,567 Kirt'])(
    'reads %s as thousands unless the journal sets --decimal-comma',
    (value) => {
      expect(isDecimal(value)).toBe(false);
      expect(isDecimal(value, true)).toBe(true);
    }
  );

  it.each(['10 USD  ; paid 87,75', '10 "FUND 1,5"', '10 USD'])(
    'ignores a comma outside the amounts of %s',
    (value) => expect(isDecimal(value, true)).toBe(false)
  );

  it('ignores the payee, comments and account names', () => {
    const entry = [
      '2026-12-01 Lunch  87,75',
      '    ; note  87,75',
      '    Assets:Fund 1,5  10 USD',
    ].join('\n');
    expect(decimalCommaLines(entry, true)).toEqual([]);
  });
});

describe('pointAmountRefusal', () => {
  const posting = { account: 'Assets:Bank', amount: '10', currency: 'USD' };

  it('names a point in an amount, a cost or a balance check', () => {
    const annotation = { amount: '1.234', currency: 'USD' };
    for (const pointed of [
      { ...posting, amount: '1.234' },
      { ...posting, cost: annotation },
      { ...posting, assertion: annotation },
    ])
      expect(pointAmountRefusal([posting, pointed])).toContain('1.234');
    expect(pointAmountRefusal([posting])).toBeNull();
  });
});
