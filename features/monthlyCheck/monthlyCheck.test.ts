import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BOOK_BALANCES_ARGS,
  buildMonthlyCheckDrafts,
  DEFAULT_FEE_ACCOUNT,
  DEFAULT_UNEXPLAINED_ACCOUNT,
  type CheckedPlace,
} from './monthlyCheck';
import { previewMonthlyCheck } from './preview';
import { parseLedgerAmounts } from '@/lib/balance/ledgerAmounts';
import { insertInDateOrder } from '@/lib/journal/dateOrder';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';
import { formatTransaction } from '@/lib/transactions/schema';

// The card's rehearsal: 0.1 BTC opened in Wallet1, 0.05 BTC sold on LBank for
// 4,500 USDT, 195 USDT sent to a cousin, and the transfers between the
// owner's own wallets never recorded. The bank holds a savings sub-account,
// whose money must not show up again in the bank's own row.
const REHEARSAL = `2026/01/01 Opening
    Assets:Crypto:Wallet1            BTC 0.1
    Assets:Bank                      USD 100
    Assets:Bank:Savings              USD 50
    Equity:Opening

2026/02/01 Sell BTC on LBank
    Assets:Crypto:LBank              USDT 4500
    Assets:Crypto:LBank              BTC -0.05 @@ USDT 4500

2026/03/01 Cousin
    Expenses:Gifts                   USDT 195
    Assets:Crypto:LBank

2026/03/02 Lent
    Assets:Receivable:Ali            USDT 10
    Assets:Crypto:Wallet2

2026/03/03 Fund Nobitex
    Assets:Crypto:Nobitex            USDT 20
    Equity:Opening

2026/03/04 Move all of it to Earn
    Assets:Crypto:Nobitex:Earn       USDT 20
    Assets:Crypto:Nobitex
`;

const place = (
  account: string,
  commodity: string,
  amount: string
): CheckedPlace => ({ account, commodity, amount });

const build = (places: CheckedPlace[]) => {
  const built = buildMonthlyCheckDrafts({
    date: '2026-12-31',
    feeAccount: DEFAULT_FEE_ACCOUNT,
    places,
  });
  if (!built.ok) throw new Error(built.message);
  return built;
};

const previewOf = (
  mainPath: string,
  places: CheckedPlace[],
  userPriceDbPath: string | null = null
) => {
  const { drafts, targetAccounts } = build(places);
  return previewMonthlyCheck(
    { readFile: (file) => fs.readFile(file, 'utf8') },
    'someone',
    { mainPath, userPriceDbPath },
    drafts,
    targetAccounts
  );
};

const REHEARSAL_PLACES = [
  place('Assets:Crypto:Wallet1', 'BTC', '0.0499'),
  place('Assets:Crypto:LBank', 'USDT', '4290'),
  place('Assets:Crypto:LBank', 'BTC', '0'),
  place('Assets:Crypto:Tabdeal', 'Kirt', '0'),
  place('Assets:Crypto:Wallet2', 'USDT', ''),
];

describe('monthly check against the real ledger', () => {
  let directory: string;
  let mainPath: string;

  beforeAll(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'monthly-check-'));
    mainPath = path.join(directory, 'main.ledger');
    await fs.writeFile(mainPath, REHEARSAL);
  });

  afterAll(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('lists each place and commodity the books hold, without receivables', async () => {
    const stdout = await withLedgerJournal(REHEARSAL, (run) =>
      run(BOOK_BALANCES_ARGS)
    );
    expect(parseLedgerAmounts(stdout)).toEqual([
      { account: 'Assets:Crypto:LBank', quantity: '-0.05', commodity: 'BTC' },
      { account: 'Assets:Crypto:Wallet1', quantity: '0.1', commodity: 'BTC' },
      { account: 'Assets:Bank', quantity: '100', commodity: 'USD' },
      { account: 'Assets:Bank:Savings', quantity: '50', commodity: 'USD' },
      { account: 'Assets:Crypto:LBank', quantity: '4305', commodity: 'USDT' },
      {
        account: 'Assets:Crypto:Nobitex:Earn',
        quantity: '20',
        commodity: 'USDT',
      },
      { account: 'Assets:Crypto:Wallet2', quantity: '-10', commodity: 'USDT' },
    ]);
  });

  it('lists a parent account whose sub-account cancels it to zero, not an emptied one', async () => {
    const journal = `2026/01/01 Opening
    Assets:Bank                      USD -20
    Assets:Bank:Savings              USD 20
    Assets:Emptied                   USD 5
    Equity:Opening

2026/01/02 Spent
    Assets:Emptied                   USD -5
    Expenses:Food
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(BOOK_BALANCES_ARGS)
    );
    expect(parseLedgerAmounts(stdout)).toEqual([
      { account: 'Assets:Bank', quantity: '-20', commodity: 'USD' },
      { account: 'Assets:Bank:Savings', quantity: '20', commodity: 'USD' },
    ]);
  });

  it('leaves out an amount too small for an assignment to book', async () => {
    const stdout = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) =>
      run(BOOK_BALANCES_ARGS)
    );
    expect(parseLedgerAmounts(stdout)).toEqual([
      { account: 'Assets:Tangem First', quantity: '0.91', commodity: 'BTC' },
    ]);
  });

  it('writes one transaction of balance assignments per commodity, skipping empty rows', () => {
    const { drafts } = build(REHEARSAL_PLACES);
    expect(drafts.map(formatTransaction)).toEqual([
      [
        '2026-12-31 Monthly check',
        '    Assets:Crypto:Wallet1                       = BTC 0.0499',
        '    Assets:Crypto:LBank                         = BTC 0',
        '    Expenses:Fees:MovingMoney',
      ].join('\n'),
      [
        '2026-12-31 Monthly check',
        '    Assets:Crypto:LBank                         = USDT 4290',
        '    Expenses:Fees:MovingMoney',
      ].join('\n'),
      [
        '2026-12-31 Monthly check',
        '    Assets:Crypto:Tabdeal                       = Kirt 0',
        '    Expenses:Fees:MovingMoney',
      ].join('\n'),
    ]);
  });

  it('has ledger work out the fee in every commodity at once', async () => {
    const preview = await previewOf(mainPath, REHEARSAL_PLACES);
    expect(preview.booked).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '0.0001', commodity: 'BTC' },
      { account: DEFAULT_FEE_ACCOUNT, quantity: '15', commodity: 'USDT' },
    ]);
    // LBank asserted to BTC 0 empties the place: the -0.05 BTC comes back.
    expect(preview.differences).toContainEqual({
      account: 'Assets:Crypto:LBank',
      quantity: '0.05',
      commodity: 'BTC',
    });
    expect(preview.gains).toEqual([]);
  });

  it('names the place holding more than the books when a fee comes out negative', async () => {
    const preview = await previewOf(mainPath, [
      place('Assets:Crypto:LBank', 'USDT', '4425'),
    ]);
    expect(preview.booked).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '-120', commodity: 'USDT' },
    ]);
    expect(preview.gains).toEqual([
      'LBank has 120 USDT more than its balance on the day. Probably an income or conversion you have not entered yet.',
    ]);
  });

  it('books nothing when a parent and its sub-account match the books', async () => {
    const preview = await previewOf(mainPath, [
      place('Assets:Bank', 'USD', '100'),
      place('Assets:Bank:Savings', 'USD', '50'),
    ]);
    expect(preview).toMatchObject({ differences: [], booked: [], gains: [] });
  });

  // ledger takes an assignment as met when the gap rounds to zero at the
  // commodity's decimals, so it books nothing for 0.004 BTC.
  it.each([
    { held: '0.91', typed: '0.906', gap: '-0.004' },
    { held: '0.906', typed: '0.91', gap: '0.004' },
  ])(
    'reports the gap ledger cannot book when $typed BTC is typed for $held',
    async ({ held, typed, gap }) => {
      const twoDecimalsPath = path.join(directory, `btc-${held}.ledger`);
      await fs.writeFile(
        twoDecimalsPath,
        [
          'commodity BTC',
          '    format BTC 1.00',
          '',
          '2026/01/01 Opening',
          `    Assets:Wallet                    BTC ${held}`,
          '    Equity:Opening',
          '',
        ].join('\n')
      );
      const preview = await previewOf(twoDecimalsPath, [
        place('Assets:Wallet', 'BTC', typed),
      ]);
      expect(preview).toMatchObject({
        before: [
          { account: 'Assets:Wallet', quantity: held, commodity: 'BTC' },
        ],
        differences: [],
        booked: [],
        unbookable: [
          { account: 'Assets:Wallet', quantity: gap, commodity: 'BTC' },
        ],
      });
    }
  );

  it('reports a whole holding too small to book, and not a place that matches', async () => {
    const tinyPath = path.join(directory, 'tiny.ledger');
    await fs.writeFile(tinyPath, TINY_HOLDING_JOURNAL);
    const preview = await previewOf(tinyPath, [
      place('Assets:Tangem First', 'BTC', '0.91'),
      place('Assets:Tangem Second', 'USDT', '0'),
    ]);
    const tiny = { account: 'Assets:Tangem Second', commodity: 'USDT' };
    expect(preview.before).toContainEqual({ ...tiny, quantity: '0.00315853' });
    expect(preview.unbookable).toEqual([{ ...tiny, quantity: '-0.00315853' }]);
  });

  // Every assignment is met here, in two commodities: 0.906 rounds to 0.91.
  it.each([
    { typed: '0.91', gaps: [] },
    { typed: '0.906', gaps: ['-0.004'] },
  ])(
    'books nothing when $typed BTC and another commodity match the books',
    async ({ typed, gaps }) => {
      const journal = [
        'commodity BTC',
        '    format BTC 1.00',
        '',
        '2026/01/01 Opening',
        '    Assets:Wallet                    BTC 0.91',
        '    Assets:Wallet                    USDT 5',
        '    Equity:Opening',
        '',
      ].join('\n');
      const matchingPath = path.join(directory, `matching-${typed}.ledger`);
      await fs.writeFile(matchingPath, journal);
      const places = [
        place('Assets:Wallet', 'BTC', typed),
        place('Assets:Wallet', 'USDT', '5'),
        place('Assets:Wallet', 'EUR', ''),
      ];
      const entries = build(places).drafts.map(formatTransaction);
      const saved = `${journal}\n${entries.join('\n\n')}\n`;
      const fees = await withLedgerJournal(saved, (run) =>
        run(['balance', DEFAULT_FEE_ACCOUNT, '--flat', '--no-total'])
      ).catch((error: { stderr: string }) => error.stderr);
      const preview = await previewOf(matchingPath, places).catch(
        (error: { stderr: string }) => error.stderr
      );
      // A met balance keeps its entry, as the record that it was checked that day.
      expect
        .soft(entries)
        .toEqual(
          [`BTC ${typed}`, 'USDT 5'].map((balance) =>
            [
              '2026-12-31 Monthly check',
              `    Assets:Wallet                               = ${balance}`,
              `    ${DEFAULT_FEE_ACCOUNT}`,
            ].join('\n')
          )
        );
      expect.soft(fees).toBe('');
      expect.soft(preview).toMatchObject({
        differences: [],
        booked: [],
        gains: [],
        unbookable: gaps.map((quantity) => ({
          account: 'Assets:Wallet',
          quantity,
          commodity: 'BTC',
        })),
      });
    }
  );

  // ledger takes one blank posting per transaction, so the fee and the
  // unexplained gap each get a transaction of their own.
  const SPLIT_PLACES: CheckedPlace[] = [
    { ...place('Assets:Crypto:LBank', 'USDT', '4290'), target: 'fee' },
    { ...place('Assets:Bank', 'USD', '96'), target: 'unexplained' },
  ];

  it('books a row marked unexplained apart from the fees', async () => {
    const { drafts } = build(SPLIT_PLACES);
    const saved = `${REHEARSAL}\n${drafts.map(formatTransaction).join('\n\n')}\n`;
    const [fees, unexplained] = await withLedgerJournal(saved, (run) =>
      Promise.all([
        run(['balance', '^Expenses:Fees', '--flat', '--no-total']),
        run(['balance', DEFAULT_UNEXPLAINED_ACCOUNT, '--flat', '--no-total']),
      ])
    );
    expect(fees.trim()).toBe('USDT 15  Expenses:Fees:MovingMoney');
    expect(unexplained.trim()).toBe('USD 4  Expenses:Unreconciled');
  });

  it('previews what goes to each account', async () => {
    const preview = await previewOf(mainPath, SPLIT_PLACES);
    expect(preview.booked).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '15', commodity: 'USDT' },
      { account: DEFAULT_UNEXPLAINED_ACCOUNT, quantity: '4', commodity: 'USD' },
    ]);
  });

  it('leaves out an entry dated after the check, as the save does', async () => {
    const laterRent = [
      '2026/12/01 Opening',
      '    Assets:Wallet                    USDT 97',
      '    Equity:Opening',
      '',
      '2027/01/15 Rent',
      '    Expenses:Rent                    USDT 30',
      '    Assets:Wallet',
      '',
    ].join('\n');
    const laterPath = path.join(directory, 'later.ledger');
    await fs.writeFile(laterPath, laterRent);
    const checked = [place('Assets:Wallet', 'USDT', '100')];
    const preview = await previewOf(laterPath, checked);

    const [draft] = build(checked).drafts;
    const saved = await withLedgerJournal(
      insertInDateOrder(laterRent, draft.date, formatTransaction(draft)),
      (run) => run(['balance', DEFAULT_FEE_ACCOUNT, '--flat', '--no-total'])
    );
    expect(saved.trim()).toBe(`USDT -3  ${DEFAULT_FEE_ACCOUNT}`);
    expect(preview.booked).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '-3', commodity: 'USDT' },
    ]);
    expect(preview.differences).toEqual([
      { account: 'Assets:Wallet', quantity: '3', commodity: 'USDT' },
    ]);
    expect(preview.date).toBe('2026-12-31');
    expect(preview.before).toEqual([
      { account: 'Assets:Wallet', quantity: '97', commodity: 'USDT' },
    ]);
  });

  // An assignment skips virtual postings and sets the own balance, so a parent
  // its sub-account cancels to zero still has one to settle against.
  it('reads the balance an assignment settles against', async () => {
    const cancelledPath = path.join(directory, 'cancelled.ledger');
    await fs.writeFile(
      cancelledPath,
      [
        '2026/01/01 Move to savings',
        '    Assets:Bank                      USD -20',
        '    Assets:Bank:Savings              USD 20',
        '    (Assets:Bank)                    USD 7',
        '',
      ].join('\n')
    );
    const preview = await previewOf(cancelledPath, [
      place('Assets:Bank', 'USD', '5'),
    ]);
    expect(preview.before).toEqual([
      { account: 'Assets:Bank', quantity: '-20', commodity: 'USD' },
    ]);
    expect(preview.differences).toEqual([
      { account: 'Assets:Bank', quantity: '25', commodity: 'USD' },
    ]);
    expect(preview.unbookable).toEqual([]);
  });

  // Bank and Cash differ by +5 and -5 USD: as fees they cancel out, and ledger
  // prints no fee posting for them. Savings grew by 4 USD, so its unexplained
  // posting is negative. That must warn about Savings alone, never about Bank.
  it('warns on a row only from its own transaction', async () => {
    const cancellingPath = path.join(directory, 'cancelling.ledger');
    await fs.writeFile(
      cancellingPath,
      [
        '2026/01/01 Opening',
        '    Assets:Bank                      USD 100',
        '    Assets:Cash                      USD 10',
        '    Assets:Savings                   USD 50',
        '    Equity:Opening',
        '',
      ].join('\n')
    );
    const feeRows = [
      place('Assets:Bank', 'USD', '105'),
      place('Assets:Cash', 'USD', '5'),
    ];
    const alone = await previewOf(cancellingPath, feeRows);
    const withUnexplained = await previewOf(cancellingPath, [
      ...feeRows,
      { ...place('Assets:Savings', 'USD', '54'), target: 'unexplained' },
    ]);
    expect(alone.gains).toEqual([]);
    expect(withUnexplained.gains).toEqual([
      ...alone.gains,
      'Savings has 4 USD more than its balance on the day. Probably an income or conversion you have not entered yet.',
    ]);
  });

  // The owner declares AUD an alias of AU$ in price-db.ledger, so the page
  // lists the bank's AUD as AU$ and the check assigns `= 290 AU$`. Read
  // without that file, the AU$ would be a commodity of its own: 290 AU$
  // more than the books, and the AUD left standing.
  it('reads the owner price-db, so an aliased commodity is the same one', async () => {
    const priceDbPath = path.join(directory, 'price-db.ledger');
    const aliasedPath = path.join(directory, 'aliased.ledger');
    await fs.writeFile(
      priceDbPath,
      [
        'commodity AU$',
        '    alias AUD',
        '    format 1.00 AU$',
        'P 2026-01-01 AU$ 0.5 USD',
        '',
      ].join('\n')
    );
    await fs.writeFile(
      aliasedPath,
      [
        '2026/01/01 Opening',
        '    Assets:Bank                      300 AUD',
        '    Assets:Bank                      10 USD',
        '    Equity:Opening',
        '',
      ].join('\n')
    );
    const preview = await previewOf(
      aliasedPath,
      [place('Assets:Bank', 'AU$', '290')],
      priceDbPath
    );
    expect(preview.booked).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '10', commodity: 'AU$' },
    ]);
    expect(preview.gains).toEqual([]);

    const typedAsAlias = await previewOf(
      aliasedPath,
      [place('Assets:Bank', 'AUD', '300.004')],
      priceDbPath
    );
    expect(typedAsAlias.unbookable).toEqual([
      { account: 'Assets:Bank', quantity: '0.004', commodity: 'AU$' },
    ]);

    // Each assignment sets the one balance, so only the last typed one holds.
    const typedTwice = await previewOf(
      aliasedPath,
      [
        place('Assets:Bank', 'AU$', '290'),
        place('Assets:Bank', 'AUD', '290.004'),
      ],
      priceDbPath
    );
    expect(typedTwice.unbookable).toEqual(typedAsAlias.unbookable);
  });

  it.each([
    { typed: '0.906', gaps: ['-0.004'] },
    { typed: '0.91', gaps: [] },
  ])(
    'finds the gaps $gaps for $typed of a quoted commodity under an account alias',
    async ({ typed, gaps }) => {
      const quotedPath = path.join(directory, 'quoted.ledger');
      await fs.writeFile(
        quotedPath,
        [
          'commodity "1INCH"',
          '    format 1.00 "1INCH"',
          'account Assets:Wallet',
          '    alias Wal',
          '',
          '2026/01/01 Opening',
          '    Assets:Wallet                    0.91 "1INCH"',
          '    Equity:Opening',
          '',
        ].join('\n')
      );
      const preview = await previewOf(quotedPath, [
        place('Wal', '"1INCH"', typed),
      ]);
      expect(preview.unbookable).toEqual(
        gaps.map((quantity) => ({
          account: 'Assets:Wallet',
          quantity,
          commodity: '"1INCH"',
        }))
      );
    }
  );

  // At 0.50 the rule moves the envelope by -0.041 after its assignment was met:
  // two decimals can book that, so it is not a gap too small to book.
  it.each(
    [
      '(Assets:Envelope)  0.1',
      'Assets:Envelope  0.1\n    Equity:Rule  -0.1',
    ].flatMap((rule) => [
      { rule, wallet: '0.91' },
      { rule, wallet: '0.50' },
    ])
  )(
    'leaves out what an automated transaction adds to the typed balances: $wallet, $rule',
    async ({ rule, wallet }) => {
      const opening = [
        'commodity BTC',
        '    format BTC 1.00',
        '',
        '2026/01/01 Opening',
        '    Assets:Wallet                    BTC 0.91',
        '    Assets:Envelope                  BTC 1',
        '    Equity:Opening',
        '',
      ].join('\n');
      const rulePath = path.join(directory, 'rule.ledger');
      await fs.writeFile(
        rulePath,
        `${opening}\n= /^Assets:Wallet$/\n    ${rule}\n`
      );
      const preview = await previewOf(rulePath, [
        place('Assets:Wallet', 'BTC', wallet),
        place('Assets:Envelope', 'BTC', '1'),
      ]);
      expect(preview.before).toEqual([
        { account: 'Assets:Envelope', quantity: '1', commodity: 'BTC' },
        { account: 'Assets:Wallet', quantity: '0.91', commodity: 'BTC' },
      ]);
      expect(preview.unbookable).toEqual([]);
    }
  );
});

describe('buildMonthlyCheckDrafts', () => {
  const input = (overrides: object) => ({
    date: '2026-12-31',
    feeAccount: DEFAULT_FEE_ACCOUNT,
    places: [place('Assets:Bank', 'USD', '10')],
    ...overrides,
  });

  it('refuses a check with every row empty', () => {
    expect(
      buildMonthlyCheckDrafts(
        input({ places: [place('Assets:Bank', 'USD', '')] })
      )
    ).toEqual({
      ok: false,
      message: 'Type the balance of at least one place.',
    });
  });

  it('refuses a difference account outside Expenses', () => {
    expect(
      buildMonthlyCheckDrafts(input({ feeAccount: 'Equity:Adjustments' }))
    ).toEqual({
      ok: false,
      message: 'The fee account must be an Expenses account.',
    });
    expect(
      buildMonthlyCheckDrafts(
        input({ unexplainedAccount: 'Equity:Adjustments' })
      )
    ).toEqual({
      ok: false,
      message: 'The unexplained account must be an Expenses account.',
    });
  });

  it('writes one transaction when both targets are the same account', () => {
    const built = buildMonthlyCheckDrafts(
      input({
        unexplainedAccount: DEFAULT_FEE_ACCOUNT,
        places: [
          place('Assets:Bank', 'USD', '10'),
          { ...place('Assets:Cash', 'USD', '5'), target: 'unexplained' },
        ],
      })
    );
    expect(built).toMatchObject({
      ok: true,
      drafts: [{ postings: [{}, {}, { account: DEFAULT_FEE_ACCOUNT }] }],
    });
  });

  it('refuses a body that is not a check', () => {
    expect(buildMonthlyCheckDrafts({ ...input({}), places: null })).toEqual({
      ok: false,
      message: 'The check could not be read.',
    });
  });

  it('names the row a bad amount came from', () => {
    expect(
      buildMonthlyCheckDrafts(
        input({ places: [place('Assets:Bank', 'USD', '1,000')] })
      )
    ).toEqual({
      ok: false,
      message: 'Assets:Bank (USD): Amount must be a number',
    });
  });

  it('names the row of a comma-decimal amount the field kept as typed', () => {
    expect(
      buildMonthlyCheckDrafts(
        input({ places: [place('Assets:Bank', 'EUR', '4.290,50')] })
      )
    ).toEqual({
      ok: false,
      message: 'Assets:Bank (EUR): Amount must be a number',
    });
  });
});
