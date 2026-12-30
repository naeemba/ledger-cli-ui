import { describe, it, expect } from 'vitest';
import {
  extractInCommodity,
  extractOwnAmounts,
  inCommodityArgs,
  isPlainDecimal,
  ownBalanceArgs,
  previewFrom,
} from './fixBalancePreview';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('ownBalanceArgs against the real ledger', () => {
  const journal = `
2026/01/01 Fees
    Expenses:Fees:Bank          5.00 USD
    Expenses:FeesOther          7.00 USD
    Expenses:Food:Lunch         3.00 USD
    Expenses:Food               1.00 USD
    Assets:Bank (Old)          -2.00 EUR
    Liabilities:Card            5.00 USD
    Liabilities:Card:Payments  -5.00 USD
    Assets:Checking

P 2026/01/01 EUR 1.10 USD
`;
  const ownOf = (account: string) =>
    withLedgerJournal(journal, async (run) =>
      extractOwnAmounts(
        await run(['--sort', '-date', ...ownBalanceArgs(account)]),
        account
      )
    );

  it('reads 0 for a parent whose only child ledger folds it into', async () => {
    expect(await ownOf('Expenses:Fees')).toEqual(['0']);
  });

  it("reads a parent's own postings, not its children's", async () => {
    expect(await ownOf('Expenses:Food')).toEqual(['1.00 USD']);
  });

  it('reads a parent whose own amount its child cancels', async () => {
    expect(await ownOf('Liabilities:Card')).toEqual(['5.00 USD']);
  });

  it('reads 0 for a top-level account with no postings of its own', async () => {
    expect(await ownOf('Expenses')).toEqual(['0']);
  });

  it('reads an account whose name a regex would misread, unconverted', async () => {
    expect(await ownOf('Assets:Bank (Old)')).toEqual(['-2.00 EUR']);
  });
});

/**
 * KIRT is the base: the old preview converted with `-X KIRT` and showed
 * 100,050 KIRT for an account whose AU$ the assignment adjusts. Commodities
 * are aliased and priced in a separate file, as on the owner's books.
 */
describe('a fix on a multi-commodity, aliased journal', () => {
  const journal = `
commodity AU$
    alias AUD
commodity KIRT
    alias Kirt
include price-db.ledger

2026/01/02 Open
    Assets:Blubank          1,000.00 AU$
    Assets:Blubank                50 Kirt
    Assets:Blubank:Saver        5.00 AUD
    Expenses:Fees:Bank    0.00002223 BTC
    Equity:Opening

2026/01/02 Open wallet
    Assets:Wallet             100.00 AU$
    Assets:Wallet              10000 KIRT
    Assets:Wallet:Saver        10.00 AU$
    Equity:Opening

2026/01/03 Exchange
    Assets:Wallet              50.00 AU$ @@ 4500 KIRT
    Assets:Wallet:Saver         5.00 AU$ @@ 400 KIRT
    Assets:Wallet
`;
  const priceDb = 'P 2026/01/01 AU$ 100 KIRT\n';
  const preview = (account: string, target: string, currency: string) =>
    withLedgerJournal(
      journal,
      async (run) => ({
        now: extractOwnAmounts(
          await run(['--sort', '-date', ...ownBalanceArgs(account)]),
          account
        ),
        inCommodity: extractInCommodity(
          await run([
            '--sort',
            '-date',
            ...inCommodityArgs(account, target, currency),
          ]),
          account
        ),
      }),
      { 'price-db.ledger': priceDb }
    );

  it('shows each commodity unconverted and adjusts only the target one', async () => {
    expect(await preview('Assets:Blubank', '1200', 'AUD')).toEqual({
      now: ['1,000.00 AU$', '50 KIRT'],
      inCommodity: { adjustment: '200.00 AU$', children: '5.00 AU$' },
    });
  });

  it('reads the target commodity through its alias', async () => {
    expect(await preview('Assets:Blubank', '27436', 'Kirt')).toEqual({
      now: ['1,000.00 AU$', '50 KIRT'],
      inCommodity: { adjustment: '27386 KIRT', children: null },
    });
  });

  it("reads a folded parent's children in the target commodity", async () => {
    expect(await preview('Expenses:Fees', '10', 'BTC')).toEqual({
      now: ['0'],
      inCommodity: {
        adjustment: '10.00000000 BTC',
        children: '0.00002223 BTC',
      },
    });
  });

  it('shows one total per commodity after an exchange, without its lots', async () => {
    expect(await preview('Assets:Wallet', '200', 'AU$')).toEqual({
      now: ['150.00 AU$', '5100 KIRT'],
      inCommodity: { adjustment: '50.00 AU$', children: '15.00 AU$' },
    });
  });

  it('finds no row when the account holds none of the commodity', async () => {
    expect(
      (await preview('Assets:Blubank:Saver', '1', 'KIRT')).inCommodity
    ).toBeNull();
  });

  it('agrees with the adjustment ledger books for the assignment', async () => {
    const booked = await withLedgerJournal(
      `${journal}
2026/01/03 Fix
    Assets:Blubank   = 1200 AUD
    Equity:Adjustments
`,
      (run) =>
        run([
          'register',
          'Equity:Adjustments',
          '--format',
          '%(display_amount)\n',
        ]),
      { 'price-db.ledger': priceDb }
    );
    expect(booked.trim()).toBe('-200.00 AU$');
  });
});

describe('a preview while editing a saved fix', () => {
  const editedUid = '01ARZ3NDEKTSV4RRFFQ69G5FAB';
  // The entries around the fix carry another uid, or none; the fixed line has
  // a comment, which ledger puts in front of the uid in its note.
  const journal = `
2026/01/02 Open
    ; :uid: 01ARZ3NDEKTSV4RRFFQ69G5FAA
    Assets:Wallet          27.4390205 USDT
    Assets:Wallet:Saver          5.00 USDT
    Equity:Opening

2026/01/03 Lunch
    Expenses:Food                   1 USDT
    Assets:Wallet

2026/01/04 Balance adjustment
    ; :uid: ${editedUid}
    Assets:Wallet                = 26.436 USDT  ; counted
    Equity:Adjustments
`;
  const read = (args: string[]) =>
    withLedgerJournal(journal, (run) => run(['--sort', '-date', ...args]));

  it('leaves the edited entry out of the balance now', async () => {
    const stdout = await read(ownBalanceArgs('Assets:Wallet', editedUid));
    expect(extractOwnAmounts(stdout, 'Assets:Wallet')).toEqual([
      '26.4390205 USDT',
    ]);
  });

  it('shows the difference the edited entry books, not 0', async () => {
    const stdout = await read(
      inCommodityArgs('Assets:Wallet', '26.436', 'USDT', editedUid)
    );
    expect(extractInCommodity(stdout, 'Assets:Wallet')).toEqual({
      adjustment: '-0.0030205 USDT',
      children: '5.0000000 USDT',
    });
  });
});

describe('isPlainDecimal', () => {
  it('accepts what ledger reads as an amount literal', () => {
    expect(isPlainDecimal('27436')).toBe(true);
    expect(isPlainDecimal('-2743.6')).toBe(true);
  });

  it('rejects anything that would change the expression', () => {
    expect(isPlainDecimal('1e5')).toBe(false);
    expect(isPlainDecimal('Infinity')).toBe(false);
    expect(isPlainDecimal('1} + {1')).toBe(false);
    expect(isPlainDecimal('')).toBe(false);
  });
});

describe('previewFrom', () => {
  const own = 'Assets:Cash|10.00 USD\n';

  it('takes the adjustment and children from the in-commodity read', () => {
    expect(
      previewFrom(
        own,
        'Assets:Cash|90.00 USD|5.00 USD\n',
        'Assets:Cash',
        '100',
        'USD'
      )
    ).toEqual({
      now: ['10.00 USD'],
      adjustment: '90.00 USD',
      children: '5.00 USD',
    });
  });

  it('adjusts by the whole target when the account holds none of it', () => {
    expect(previewFrom(own, '', 'Assets:Cash', '1200', 'AUD')).toEqual({
      now: ['10.00 USD'],
      adjustment: '1,200 AUD',
      children: null,
    });
  });

  it('shows no adjustment or children without a target to aim at', () => {
    expect(previewFrom(own, null, 'Assets:Cash', '', '')).toEqual({
      now: ['10.00 USD'],
      adjustment: null,
      children: null,
    });
  });
});
