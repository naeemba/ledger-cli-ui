import { describe, it, expect } from 'vitest';
import { netWorthRowsToCsv } from './csv';
import { netWorthRegisterArguments, parseNetWorthRows } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { totalLines } from '@/utils/totalLines';

describe('parseNetWorthRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parseNetWorthRows('')).toEqual([]);
  });

  it('keeps the last total per month and carries it through quiet months', () => {
    const stdout =
      'NNN2024/01/01|true|100|$100\nNNN2024/01/01|true|120|$120\nNNN2024/03/01|true|150|$150\n';
    expect(parseNetWorthRows(stdout, new Date(2024, 3, 15))).toEqual([
      { date: '2024/01/01', value: 120, amount: '$120' },
      { date: '2024/02/01', value: 120, amount: '$120' },
      { date: '2024/03/01', value: 150, amount: '$150' },
      { date: '2024/04/01', value: 150, amount: '$150' },
    ]);
  });

  it("fills to today's month across a year boundary", () => {
    const stdout = 'NNN2024/11/01|true|12000|USD 12,000.00\n';
    expect(parseNetWorthRows(stdout, new Date(2025, 0, 2))).toEqual([
      { date: '2024/11/01', value: 12000, amount: 'USD 12,000.00' },
      { date: '2024/12/01', value: 12000, amount: 'USD 12,000.00' },
      { date: '2025/01/01', value: 12000, amount: 'USD 12,000.00' },
    ]);
  });

  it('gives one closing total per month from a real multi-commodity register', async () => {
    // January closes at 100 KIRT x $2 + 50 DAI = $250. February revalues KIRT
    // to $3 and posts to three accounts, so ledger prints four rows for it:
    // 110 KIRT x $3 + 30 DAI - $30 = $330. May's postings net to zero, and its
    // only change is KIRT at $5: 110 x $5 + 0 DAI - $0 = $550.
    const journal = `P 2024/01/01 KIRT $2
P 2024/01/01 DAI $1
P 2024/02/01 KIRT $3
P 2024/05/02 KIRT $5

2024/01/05 Opening
    Assets:Bank          100 KIRT
    Assets:Wallet        50 DAI
    Equity:Opening

2024/02/03 Swap
    Assets:Bank          10 KIRT
    Assets:Wallet        -20 DAI
    Income:Misc

2024/02/10 Card
    Liabilities:Card     $-30
    Expenses:Food

2024/05/20 Pay card
    Liabilities:Card     $30
    Assets:Wallet        -30 DAI
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(netWorthRegisterArguments('$', new Date(2024, 4, 31)))
    );
    expect(parseNetWorthRows(stdout, new Date(2024, 4, 31))).toEqual([
      { date: '2024/01/01', value: 250, amount: '$250.00' },
      { date: '2024/02/01', value: 330, amount: '$330.00' },
      { date: '2024/03/01', value: 330, amount: '$330.00' },
      { date: '2024/04/01', value: 330, amount: '$330.00' },
      { date: '2024/05/01', value: 550, amount: '$550.00' },
    ]);
  });

  it("has a point for every month to today, the last being today's balance", async () => {
    // The last posting is in September; KIRT then moves to $5 in October and
    // $7 in December. Today is 2026/12/06, so the December 20 price and the
    // January entry are in the future and count for nothing yet. The journal
    // is out of date order on purpose.
    const today = new Date(2026, 11, 6);
    const journal = `P 2026/07/01 KIRT $2
P 2026/07/01 DAI $1
P 2026/08/01 KIRT $3
P 2026/10/02 KIRT $5
P 2026/12/02 KIRT $7
P 2026/12/20 KIRT $9

2026/09/20 Spend more
    Assets:Wallet        -5 DAI
    Liabilities:Card     $-10
    Expenses:Food

2026/07/05 Opening
    Assets:Bank          100 KIRT
    Assets:Wallet        50 DAI
    Equity:Opening

2026/08/03 Swap
    Assets:Bank          10 KIRT
    Assets:Wallet        -20 DAI
    Income:Misc

2026/08/10 Card
    Liabilities:Card     $-30
    Expenses:Food

2027/01/05 Future
    Assets:Wallet        100 DAI
    Income:Misc
`;
    const [register, balanceToday] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        run(netWorthRegisterArguments('$', today)),
        run([
          'bal',
          '^Assets',
          '^Liabilities',
          '-X',
          '$',
          '-e',
          '2026-12-07',
          '--collapse',
          '--format',
          '%T\n',
        ]),
      ])
    );
    const rows = parseNetWorthRows(register, today);
    expect(rows.map((row) => [row.date, row.amount])).toEqual([
      ['2026/07/01', '$250.00'],
      ['2026/08/01', '$330.00'],
      ['2026/09/01', '$315.00'],
      ['2026/10/01', '$535.00'],
      ['2026/11/01', '$535.00'],
      ['2026/12/01', '$755.00'],
    ]);
    expect(rows.at(-1)?.amount).toBe(balanceToday.trim().split('\n').at(-1));
  });

  it('reads no number from a close holding a commodity with no price', async () => {
    // Shaped like the owner's journal: price-db.ledger declares KIRT the
    // default with Kirt as its alias, AU$ with AUD, and prices AU$. AAA has
    // no price and sorts before KIRT, so ledger prints it first: November's
    // close is 3 AAA and 302,000 KIRT, never 3.
    const priceDb = `commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD

P 2026/01/01 AU$ 1000 KIRT
`;
    const journal = `include price-db.ledger

2026/10/05 Opening balances
    Assets:Blubank       2000 Kirt
    Assets:Bank           300 AUD
    Equity:Opening

2026/11/03 Coins
    Assets:Vault            3 AAA
    Equity:Opening
`;
    const today = new Date(2026, 11, 6);
    const stdout = await withLedgerJournal(
      journal,
      (run) => run(netWorthRegisterArguments('KIRT', today)),
      { 'price-db.ledger': priceDb }
    );
    const rows = parseNetWorthRows(stdout, today);
    expect(rows.map(({ date, value }) => [date, value])).toEqual([
      ['2026/10/01', 302000],
      ['2026/11/01', null],
      ['2026/12/01', null],
    ]);
    expect(totalLines(rows.at(-1)?.amount ?? '')).toEqual([
      '3 AAA',
      '302000 KIRT',
    ]);
  });

  it('reads the quantity from ledger, not the rendered total', async () => {
    // A base written European style renders `1.234,56 EUR`; a regex over that
    // reads 1.234. Ledger's own quantity reads it right, rounded as shown.
    const journal = `commodity 1.000,00 EUR

2026/10/05 Opening
    Assets:Bank      1.234,56 EUR
    Equity:Opening

2026/11/06 Coins
    Assets:Wallet    0,12345678 BTC
    Equity:Opening

P 2026/11/01 BTC 1,00 EUR
`;
    const today = new Date(2026, 10, 20);
    const stdout = await withLedgerJournal(journal, (run) =>
      run(netWorthRegisterArguments('EUR', today))
    );
    expect(parseNetWorthRows(stdout, today)).toEqual([
      { date: '2026/10/01', value: 1234.56, amount: '1.234,56 EUR' },
      { date: '2026/11/01', value: 1234.68, amount: '1.234,68 EUR' },
    ]);
  });

  it('gives each close as the page shows it, never a conversion’s every digit', async () => {
    // KIRT shows 4 decimals (the Kirt posting), and USD converts at a rate
    // that leaves more: 120.25 USD is 14,314,909.80725 KIRT, so the close,
    // 10 KIRT more, is 14,314,919.80725, which ledger shows as .8072.
    const priceDb = `commodity KIRT
    alias Kirt
    default
commodity USD

P 2026/10/01 USD 119042.9090 Kirt
`;
    const journal = `include price-db.ledger

2026/10/02 Opening
    Assets:Cash      10.0000 Kirt
    Assets:Bank       120.25 USD
    Equity:Opening
`;
    const today = new Date(2026, 9, 20);
    const stdout = await withLedgerJournal(
      journal,
      (run) => run(netWorthRegisterArguments('KIRT', today)),
      { 'price-db.ledger': priceDb }
    );
    const rows = parseNetWorthRows(stdout, today);
    expect(rows).toEqual([
      {
        date: '2026/10/01',
        value: 14314919.8072,
        amount: '14314919.8072 KIRT',
      },
    ]);
    expect(netWorthRowsToCsv(rows, 'KIRT')).toBe(
      'month,net_worth,currency\n2026-10,14314919.8072,KIRT\n'
    );
  });

  it('has a close for a month whose converted total rounds to zero', async () => {
    const journal = `commodity BTC
    format BTC 1.00
commodity USDT
    format USDT 1.00

P 2026/07/01 USDT BTC 0.00001

2026/07/02 Opening
    Assets:Wallet    USDT 0.00315853
    Equity:Opening
`;
    const today = new Date(2026, 6, 20);
    const stdout = await withLedgerJournal(journal, (run) =>
      run(netWorthRegisterArguments('BTC', today))
    );
    expect(parseNetWorthRows(stdout, today)).toEqual([
      { date: '2026/07/01', value: 0.00000003, amount: 'BTC 0.00000003' },
    ]);
  });
});
