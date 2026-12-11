import { describe, it, expect } from 'vitest';
import { cashFlowRowsToCsv } from './csv';

describe('cashFlowRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(cashFlowRowsToCsv([], 'USD')).toBe(
      'month,income,expenses,net,currency\n'
    );
  });

  it('writes a converted month as numbers, a side with no posting empty', () => {
    expect(
      cashFlowRowsToCsv(
        [
          {
            month: '2026-05-01',
            income: { lines: [], value: 0, inBaseCurrency: true },
            expenses: { lines: ['$50'], value: 50, inBaseCurrency: true },
            net: { lines: ['$-50'], value: -50, inBaseCurrency: true },
          },
        ],
        '$'
      )
    ).toBe('month,income,expenses,net,currency\n2026-05,,50,-50,$\n');
  });
});
