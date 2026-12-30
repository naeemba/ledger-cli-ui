import { describe, expect, it } from 'vitest';
import { shownAmount, shownQuantity } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

// A base worth far more than the holdings, in a journal that shows it with two
// decimals: every holding under BTC 0.005 renders as BTC 0.00.
const journal = (format: string) => `commodity BTC
    format ${format}

P 2026/07/01 KIRT ${format.replace(/1\.00/, '0.000000000083333333333')}

2026/07/02 Holdings
    Assets:Forty        40 KIRT
    Assets:Owed        -40 KIRT
    Assets:One           1 KIRT
    Assets:Thousands  4000 KIRT
    Assets:Whole     24000000000 KIRT
    Assets:Nothing       0 KIRT
    Assets:Mixed    24000000000 KIRT
    Assets:Mixed         5 EUR
    Equity:Opening
`;

const shown = async (expression: string, format = 'BTC 1.00') => {
  const stdout = await withLedgerJournal(journal(format), (ledger) =>
    ledger([
      'balance',
      'Assets',
      '-X',
      'BTC',
      '--flat',
      '--empty',
      '--no-total',
      '--format',
      `;%A|%${expression}`,
    ])
  );
  return Object.fromEntries(
    stdout
      .split(';Assets:')
      .slice(1)
      .map((row) => row.split('|'))
  );
};

describe('a converted amount under its currency’s decimals (ledger 3.4.1)', () => {
  it('prints its digits, and any other amount as ledger renders it', async () => {
    expect(await shown(shownAmount('display_total'))).toEqual({
      Forty: 'BTC 0.0000000033333333',
      Owed: 'BTC -0.0000000033333333',
      One: 'BTC 0.0000000000833333',
      Thousands: 'BTC 0.00000033',
      Whole: 'BTC 2.00',
      Nothing: '0',
      Mixed: 'BTC 2.00\n5 EUR',
    });
  });

  it('keeps the commodity on the side the journal writes it', async () => {
    const rows = await shown(shownAmount('display_total'), '1.00 BTC');
    expect(rows.Forty).toBe('0.0000000033333333 BTC');
    expect(rows.Owed).toBe('-0.0000000033333333 BTC');
  });

  it('gives the same figure as a plain number', async () => {
    expect(await shown(shownQuantity('display_total'))).toEqual({
      Forty: '0.0000000033333333',
      Owed: '-0.0000000033333333',
      One: '0.0000000000833333',
      Thousands: '0.00000033',
      Whole: '2',
      Nothing: '0',
      Mixed: '',
    });
  });
});
