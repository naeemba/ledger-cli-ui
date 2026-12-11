import { describe, expect, it, vi } from 'vitest';
import { getAvailableCurrencies } from './getAvailableCurrencies';

// What ledger 3.4.1 prints for `commodity AU$ / alias AUD` and
// `commodity Kirt / alias KIRT`: the commodities, never their aliases.
vi.mock('@/utils/runLedger', () => ({ default: async () => 'AU$\nKirt\n' }));
vi.mock('./getBaseCurrency', () => ({ getBaseCurrency: async () => 'AUD' }));
vi.mock('./getCommodityAliasMap', () => ({
  getCommodityAliasMap: async () =>
    new Map([
      ['AUD', 'AU$'],
      ['KIRT', 'Kirt'],
    ]),
}));

describe('getAvailableCurrencies', () => {
  it('names a base saved as an alias by its commodity, listed once', async () => {
    expect(await getAvailableCurrencies()).toEqual({
      base: 'AU$',
      currencies: ['AU$', 'Kirt'],
    });
  });
});
