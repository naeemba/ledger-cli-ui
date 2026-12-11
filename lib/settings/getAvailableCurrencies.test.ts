import { describe, expect, it, vi } from 'vitest';
import { getAvailableCurrencies } from './getAvailableCurrencies';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

// ledger lists a commodity by its own name, never its alias: the real binary
// answers here, so a build that starts listing aliases fails this test.
const JOURNAL = `commodity AU$
    alias AUD
commodity Kirt
    alias KIRT

2026-01-01 Opening
    Assets:Bank    100 AUD
    Assets:Kirt    5 KIRT
    Equity:Opening
`;

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => withLedgerJournal(JOURNAL, (run) => run(args)),
}));
vi.mock('./getBaseCurrency', () => ({ getBaseCurrency: async () => 'AUD' }));
vi.mock('./getCommodityDeclarations', () => ({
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
