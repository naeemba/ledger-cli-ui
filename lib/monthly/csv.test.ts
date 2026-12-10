import { describe, it, expect } from 'vitest';
import { cashFlowRowsToCsv } from './csv';

describe('cashFlowRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(cashFlowRowsToCsv([], 'USD')).toBe(
      'month,income,expenses,net,currency\n'
    );
  });

  it('leaves a side with no posting empty', () => {
    expect(
      cashFlowRowsToCsv(
        [
          {
            month: '2026-05-01',
            income: { lines: [], inBaseCurrency: true },
            expenses: { lines: ['$50'], inBaseCurrency: true },
            net: { lines: ['$-50'], inBaseCurrency: true },
          },
        ],
        '$'
      )
    ).toBe('month,income,expenses,net,currency\n2026-05,,$50,$-50,$\n');
  });
});
