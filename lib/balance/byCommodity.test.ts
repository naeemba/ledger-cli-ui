import { describe, it, expect } from 'vitest';
import { commodityAmountsCsv } from './byCommodity';

describe('commodityAmountsCsv', () => {
  it('keeps a quantity ledger could not read as a blank cell and drops a real zero', () => {
    expect(
      commodityAmountsCsv(
        ['account', 'amount', 'currency'],
        [
          { name: 'Assets:Broker', quantity: '', commodity: 'BTC' },
          { name: 'Assets:Bank', quantity: '0', commodity: 'KIRT' },
        ]
      )
    ).toBe('account,amount,currency\nAssets:Broker,,BTC\n');
  });
});
