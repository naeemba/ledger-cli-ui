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

it.each([
  ['BTC 1.00', 'BTC 0.005'],
  ['BTC1.00', 'BTC0.005'],
  ['1.00 BTC', '0.005 BTC'],
])(
  'places the commodity of a small sum of two as the journal does: %s (ledger 3.4.1)',
  async (format, sum) => {
    const price = (amount: string) => format.replace('1.00', amount);
    const stdout = await withLedgerJournal(
      `commodity BTC
    format ${format}
P 2026/07/01 KIRT ${price('0.00004')}
P 2026/07/01 EUR ${price('0.5')}

2026/07/02 Holdings
    Assets:Both      100 KIRT
    Assets:Both    0.002 EUR
    Equity:Opening
`,
      (ledger) =>
        ledger([
          'balance',
          'Assets',
          '-X',
          'BTC',
          '--flat',
          '--empty',
          '--no-total',
          '--format',
          `%${shownAmount('display_total')}`,
        ])
    );
    expect(stdout).toBe(sum);
  }
);

it('sees past a digit in the name of a commodity (ledger 3.4.1)', async () => {
  const stdout = await withLedgerJournal(
    `commodity "1INCH"
    format 1.00 "1INCH"

2026/07/02 Holdings
    Assets:Some      5 "1INCH"
    Assets:Dust      0.004 "1INCH"
    Equity:Opening
`,
    (ledger) =>
      ledger([
        'balance',
        'Assets',
        '--flat',
        '--empty',
        '--no-total',
        '--format',
        `%${shownAmount('display_total')}\n`,
      ])
  );
  expect(stdout.trim().split('\n')).toEqual(['0.004 "1INCH"', '5.00 1INCH']);
});

// A whole-number price converts to an amount ledger tests as non-zero, unlike
// the journal above, and one that holds only hidden parts has no `quantity()`.
it('reads a value converted at a whole-number price (ledger 3.4.1)', async () => {
  const rows = (expression: string) =>
    withLedgerJournal(
      `commodity BTC
    format BTC 1.00
commodity ZZZ
    format 1.00 ZZZ
P 2026/07/01 BTC 12000000000 KIRT

2026/07/02 Holdings
    Assets:Both      40 KIRT
    Assets:Both      0.001 ZZZ
    Assets:Forty     40 KIRT
    Equity:Opening
`,
      (ledger) =>
        ledger([
          'balance',
          'Assets',
          '-X',
          'BTC',
          '--flat',
          '--empty',
          '--no-total',
          '--format',
          `%A|%${expression}\n`,
        ])
    );
  expect(await rows(shownAmount('display_total'))).toBe(
    'Assets:Both|BTC 0.00\nAssets:Forty|BTC 0.0000000033333333\n'
  );
  expect(await rows(shownQuantity('display_total'))).toBe(
    'Assets:Both|0\nAssets:Forty|0.0000000033333333\n'
  );
});

it('reads a converted amount in a --decimal-comma journal (ledger 3.4.1)', async () => {
  const rows = (expression: string) =>
    withLedgerJournal(
      `--decimal-comma

commodity USD
    format USD 1,00
P 2026/07/01 USD 100000 KIRT

2026/07/02 Holdings
    Assets:Big       149000 KIRT
    Assets:Small     100 KIRT
    Assets:Tiny      0,00004 KIRT
    Equity:Opening
`,
      (ledger) =>
        ledger([
          'balance',
          'Assets',
          '-X',
          'USD',
          '--flat',
          '--empty',
          '--no-total',
          '--format',
          `%A|%${expression}\n`,
        ])
    );
  expect(await rows(shownAmount('display_total'))).toBe(
    'Assets:Big|USD 1,49\nAssets:Small|USD 0,001\nAssets:Tiny|USD 0,0000000004\n'
  );
  expect(await rows(shownQuantity('display_total'))).toBe(
    'Assets:Big|1,49\nAssets:Small|0,001\nAssets:Tiny|0,0000000004\n'
  );
});
