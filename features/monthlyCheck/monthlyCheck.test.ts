import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BOOK_BALANCES_ARGS,
  buildMonthlyCheckDraft,
  DEFAULT_FEE_ACCOUNT,
  parseLedgerAmounts,
  type CheckedPlace,
} from './monthlyCheck';
import { previewMonthlyCheck } from './preview';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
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

const draftOf = (places: CheckedPlace[]) => {
  const built = buildMonthlyCheckDraft({
    date: '2026-12-31',
    feeAccount: DEFAULT_FEE_ACCOUNT,
    places,
  });
  if (!built.ok) throw new Error(built.message);
  return built.draft;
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

  it('writes one transaction of balance assignments, skipping empty rows', () => {
    expect(formatTransaction(draftOf(REHEARSAL_PLACES))).toBe(
      [
        '2026-12-31 Monthly check',
        '    Assets:Crypto:Wallet1                       = BTC 0.0499',
        '    Assets:Crypto:LBank                         = USDT 4290',
        '    Assets:Crypto:LBank                         = BTC 0',
        '    Assets:Crypto:Tabdeal                       = Kirt 0',
        '    Expenses:Fees:MovingMoney',
      ].join('\n')
    );
  });

  it('has ledger work out the fee in every commodity at once', async () => {
    const preview = await previewMonthlyCheck(
      mainPath,
      draftOf(REHEARSAL_PLACES),
      DEFAULT_FEE_ACCOUNT
    );
    expect(preview.fees).toEqual([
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
    const preview = await previewMonthlyCheck(
      mainPath,
      draftOf([place('Assets:Crypto:LBank', 'USDT', '4425')]),
      DEFAULT_FEE_ACCOUNT
    );
    expect(preview.fees).toEqual([
      { account: DEFAULT_FEE_ACCOUNT, quantity: '-120', commodity: 'USDT' },
    ]);
    expect(preview.gains).toEqual([
      'LBank has 120 USDT more than your books. Probably an income or conversion you have not entered yet.',
    ]);
  });

  it('books nothing when a parent and its sub-account match the books', async () => {
    const preview = await previewMonthlyCheck(
      mainPath,
      draftOf([
        place('Assets:Bank', 'USD', '100'),
        place('Assets:Bank:Savings', 'USD', '50'),
      ]),
      DEFAULT_FEE_ACCOUNT
    );
    expect(preview).toEqual({ differences: [], fees: [], gains: [] });
  });
});

describe('buildMonthlyCheckDraft', () => {
  const input = (overrides: object) => ({
    date: '2026-12-31',
    feeAccount: DEFAULT_FEE_ACCOUNT,
    places: [place('Assets:Bank', 'USD', '10')],
    ...overrides,
  });

  it('refuses a check with every row empty', () => {
    expect(
      buildMonthlyCheckDraft(
        input({ places: [place('Assets:Bank', 'USD', '')] })
      )
    ).toEqual({
      ok: false,
      message: 'Type the balance of at least one place.',
    });
  });

  it('refuses a difference account outside Expenses', () => {
    expect(
      buildMonthlyCheckDraft(input({ feeAccount: 'Equity:Adjustments' }))
    ).toMatchObject({ ok: false });
  });

  it('refuses a body that is not a check', () => {
    expect(buildMonthlyCheckDraft({ ...input({}), places: null })).toEqual({
      ok: false,
      message: 'The check could not be read.',
    });
  });

  it('names the row a bad amount came from', () => {
    expect(
      buildMonthlyCheckDraft(
        input({ places: [place('Assets:Bank', 'USD', '1,000')] })
      )
    ).toEqual({
      ok: false,
      message: 'Assets:Bank (USD): Amount must be a number',
    });
  });

  it('names the row of a comma-decimal amount the field kept as typed', () => {
    expect(
      buildMonthlyCheckDraft(
        input({ places: [place('Assets:Bank', 'EUR', '4.290,50')] })
      )
    ).toEqual({
      ok: false,
      message: 'Assets:Bank (EUR): Amount must be a number',
    });
  });
});
