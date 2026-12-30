import { describe, expect, it } from 'vitest';
import { shownAmount, shownQuantity } from './parse';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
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
  const rows = (expression: string, conversion: string[] = ['-X', 'BTC']) =>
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
          ...conversion,
          '--flat',
          '--empty',
          '--no-total',
          '--format',
          `%A|%${expression}\n`,
        ])
    );
  expect(await rows(shownAmount('display_total'))).toBe(
    'Assets:Both|BTC 0.0000000033333333\nAssets:Forty|BTC 0.0000000033333333\n'
  );
  const quantities =
    'Assets:Both|0.0000000033333333\nAssets:Forty|0.0000000033333333\n';
  expect(await rows(shownQuantity('display_total'))).toBe(quantities);
  expect(
    await rows(shownQuantity('display_total', 'BTC'), valuedAtEndOf('BTC'))
  ).toBe(quantities);
});

describe('a tiny converted amount beside another currency (ledger 3.4.1)', () => {
  // `AAA` sorts before BTC and `EUR` after it. ZZZ is a leftover too small for
  // its own format.
  const rows = (price: string, conversion: string[], expression: string) =>
    withLedgerJournal(
      `commodity BTC
    format BTC 1.00
commodity ZZZ
    format 1.00 ZZZ
P 2026/07/01 ${price}

2026/07/02 Holdings
    Assets:Forty     40 KIRT
    Assets:Forty      5 EUR
    Assets:Owed     -40 KIRT
    Assets:Owed       5 EUR
    Assets:Three     40 KIRT
    Assets:Three      5 EUR
    Assets:Three      3 AAA
    Assets:Three      0.001 ZZZ
    Assets:Whole     24000000000 KIRT
    Assets:Whole      0.001 ZZZ
    Equity:Opening
`,
      (ledger) =>
        ledger([
          'balance',
          'Assets',
          ...conversion,
          '--flat',
          '--empty',
          '--no-total',
          '--format',
          `%A|%${expression}\n`,
        ])
    );
  const exchange = ['-X', 'BTC'];

  // Ledger shows the first price's BTC part as 0.00 and drops the second's.
  it.each(['BTC 12000000000 KIRT', 'KIRT BTC 0.000000000083333333333'])(
    'prints its digits, and gives no single number, at P %s',
    async (price) => {
      const expected = `Assets:Forty|BTC 0.0000000033333333
5 EUR
Assets:Owed|BTC -0.0000000033333333
5 EUR
Assets:Three|3 AAA
BTC 0.0000000033333333
5 EUR
Assets:Whole|BTC 2.00
`;
      expect(await rows(price, exchange, shownAmount('display_total'))).toBe(
        expected
      );
      expect(
        await rows(
          price,
          valuedAtEndOf('BTC'),
          shownAmount('display_total', 'BTC')
        )
      ).toBe(expected);
      // Never the 5 of `5 EUR`, whether or not ledger shows the BTC part.
      const quantities =
        'Assets:Forty|\nAssets:Owed|\nAssets:Three|\nAssets:Whole|2\n';
      expect(await rows(price, exchange, shownQuantity('display_total'))).toBe(
        quantities
      );
      expect(
        await rows(
          price,
          valuedAtEndOf('BTC'),
          shownQuantity('display_total', 'BTC')
        )
      ).toBe(quantities);
    }
  );

  it('leaves a report that converts nothing as ledger renders it', async () => {
    const stdout = await rows(
      'BTC 12000000000 KIRT',
      [],
      shownAmount('display_total')
    );
    expect(stdout).toContain('Assets:Three|3 AAA\n5 EUR\n40 KIRT\nAssets:');
  });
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
