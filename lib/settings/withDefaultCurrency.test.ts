import { describe, it, expect } from 'vitest';
import { parseCommodityList } from './parseCommodityList';
import { withDefaultCurrency } from './withDefaultCurrency';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

// Declares AU$ (alias AUD) and KIRT (alias Kirt), and posts nothing in USD.
const JOURNAL = `commodity AU$
    alias AUD
commodity KIRT
    alias Kirt

2026-01-01 Opening
    Assets:Bank    100 AU$
    Equity:Opening

2026-01-02 Kirt
    Assets:Kirt    5 Kirt
    Equity:Opening
`;

const pickerOptions = (base: string, defaultCurrency: string) =>
  withLedgerJournal(JOURNAL, async (run) =>
    withDefaultCurrency(
      parseCommodityList(await run(['commodities']), base),
      defaultCurrency
    )
  );

describe('currency picker options', () => {
  it('offers the default back while a session override is on', async () => {
    expect(await pickerOptions('AU$', 'USD')).toEqual(['AU$', 'KIRT', 'USD']);
  });

  it('does not list the default twice when it is the base', async () => {
    expect(await pickerOptions('USD', 'USD')).toEqual(['USD', 'AU$', 'KIRT']);
  });

  it('does not add a case-variant of a listed currency', async () => {
    expect(await pickerOptions('AU$', 'Kirt')).toEqual(['AU$', 'KIRT']);
  });

  it('slots the default in alphabetically, not at the end', async () => {
    expect(await pickerOptions('AU$', 'EUR')).toEqual(['AU$', 'EUR', 'KIRT']);
  });
});
