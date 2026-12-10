import { describe, it, expect } from 'vitest';
import { netWorthRowsToCsv } from './csv';

describe('netWorthRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(netWorthRowsToCsv([], 'USD')).toBe('month,net_worth,currency\n');
  });

  it('emits one row per month using YYYY-MM keys', () => {
    expect(
      netWorthRowsToCsv(
        [
          {
            date: '2024/01/01',
            value: 12000,
            amount: '',
            inBaseCurrency: true,
          },
          {
            date: '2024/02/01',
            value: 12500,
            amount: '',
            inBaseCurrency: true,
          },
        ],
        'USD'
      )
    ).toBe(
      'month,net_worth,currency\n2024-01,12000.00,USD\n2024-02,12500.00,USD\n'
    );
  });

  it('gives a month it could not convert one line per amount, with no currency', () => {
    expect(
      netWorthRowsToCsv(
        [
          {
            date: '2026/11/01',
            value: null,
            amount: '3 AAA\n302000 KIRT',
            inBaseCurrency: false,
          },
        ],
        'KIRT'
      )
    ).toBe('month,net_worth,currency\n2026-11,3 AAA,\n2026-11,302000 KIRT,\n');
  });
});
