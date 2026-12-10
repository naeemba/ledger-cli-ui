import { describe, it, expect } from 'vitest';
import { periodicBalanceRowsToCsv } from './csvPeriodic';

describe('periodicBalanceRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(periodicBalanceRowsToCsv([], 'USD')).toBe(
      'account,spend,currency\n'
    );
  });

  it('names the currency only on a row ledger found wholly in it', () => {
    expect(
      periodicBalanceRowsToCsv(
        [
          {
            account: 'Expenses:Food',
            amount: '5 KIRT',
            otherAmounts: ['10 USD'],
            inBaseCurrency: false,
          },
          {
            account: 'Expenses:Rent',
            amount: 'USD 1500.00',
            inBaseCurrency: true,
          },
        ],
        'USD'
      )
    ).toBe(
      'account,spend,currency\n' +
        'Expenses:Food,5 KIRT,\n' +
        'Expenses:Food,10 USD,\n' +
        'Expenses:Rent,USD 1500.00,USD\n'
    );
  });
});
