import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getJournalDir } from './layout';
import { JournalRepository } from './repository';
import { JournalService } from './service';
import { compileRecurringPostings } from '@/features/recurring/recurringPostings';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withOwnerJournal } from '@/lib/test-utils/ledger';

// The owner's price-db.ledger, apart from the journal: it declares the
// aliases (`Kirt` is KIRT, `AUD` is AU$) and prices both commodities.
const OWNER_PRICE_DB = `commodity USD
commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD

P 2026-01-01 KIRT 0.01 USD
P 2026-01-01 AU$ 0.65 USD
`;

const JOURNAL = `2026-01-01 Opening balances
    Assets:Bank         10000 KIRT
    Assets:Bank           300 AUD
    Assets:Wallet        2000 Kirt
    Equity:Opening

2026-01-02 Lunch
    Expenses:Food           5 Kirt
    Assets:Bank
`;

const row = (account: string, amount: string, currency: string) => ({
  account,
  amount,
  currency,
});

// The postings the form posts for a bill paid from the bank, with a part
// typed on the wallet.
const splitBill = (bill: string, part: string, currency = 'KIRT') => {
  const compiled = compileRecurringPostings([
    row('Expenses:Rent', bill, currency),
    row('Assets:Bank', '', ''),
    row('Assets:Wallet', part, currency === 'AU$' ? 'AUD' : currency),
  ]);
  if (!compiled.ok) throw new Error(compiled.error);
  return compiled.postings;
};

describe('JournalService: a bill split across paying accounts', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  const dir = () => getJournalDir('test-user');
  const main = () => path.join(dir(), 'main.ledger');

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-split-bill-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    await fs.mkdir(dir(), { recursive: true });
    await fs.writeFile(main(), JOURNAL);
    await fs.writeFile(path.join(dir(), 'price-db.ledger'), OWNER_PRICE_DB);
    await push('test-user');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const schedule = { unit: 'month', count: 1, anchor: '2026-02-01' } as const;
  const saved = async () =>
    (await service.listRecurring('test-user'))[0]?.postings.map(
      ({ account, amount, currency }) => ({ account, amount, currency })
    );

  it('refuses a part larger than the bill, under the part, and writes nothing', async () => {
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings: splitBill('900', '1000') },
      '2026-02-01'
    );
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      fieldErrors: {
        'postings.2.amount': 'Part is larger than the bill (900).',
      },
    });
    expect(await fs.readFile(main(), 'utf-8')).toBe(JOURNAL);
  });

  it('writes a part equal to the bill as its one payer, with no 0 line', async () => {
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings: splitBill('900', '900') },
      '2026-02-01'
    );
    expect(result.ok).toBe(true);
    expect(await saved()).toEqual([
      { account: 'Expenses:Rent', amount: '900', currency: 'KIRT' },
      { account: 'Assets:Wallet', amount: '-900', currency: 'KIRT' },
    ]);
  });

  it('settles a paying part that carries a comment as one without it', async () => {
    const [bill, remainder, part] = splitBill('900', '300');
    const postings = [bill!, remainder!, { ...part!, comment: 'my share' }];
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings },
      '2026-02-01'
    );
    expect(result.ok).toBe(true);
    expect(await saved()).toEqual([
      { account: 'Expenses:Rent', amount: '900', currency: 'KIRT' },
      { account: 'Assets:Bank', amount: '', currency: '' },
      { account: 'Assets:Wallet', amount: '-300', currency: 'KIRT' },
    ]);
  });

  it('takes a part in AUD on an AU$ bill, written in the bill spelling', async () => {
    const result = await service.addBudget('test-user', {
      schedule,
      postings: splitBill('900', '200', 'AU$'),
    });
    expect(result.ok).toBe(true);
    expect(await saved()).toEqual([
      { account: 'Expenses:Rent', amount: '900', currency: 'AU$' },
      { account: 'Assets:Bank', amount: '', currency: '' },
      { account: 'Assets:Wallet', amount: '-200', currency: 'AU$' },
    ]);
    // ledger, reading the saved line with the owner's price-db, budgets the
    // bank for what the wallet leaves.
    const budget = await withOwnerJournal(
      {
        mainPath: main(),
        userPriceDbPath: path.join(dir(), 'price-db.ledger'),
      },
      '',
      (run) => run(['budget', '^Assets', '--period', '2026/02', '--flat'])
    );
    expect(budget).toMatch(/-700 AU\$.*Assets:Bank/);
    expect(budget).toMatch(/-200 AU\$.*Assets:Wallet/);
  });

  it('refuses a part in a currency other than the bill', async () => {
    const postings = splitBill('900', '200');
    postings[2] = { ...postings[2]!, currency: 'USD' };
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings },
      '2026-02-01'
    );
    expect(result.ok || result.fieldErrors).toEqual({
      'postings.2.amount':
        "Pay the part from Assets:Wallet in the bill's currency, KIRT, or use Add transaction.",
    });
  });

  it('keeps the paying line when the journal reaches it through an alias', async () => {
    // ledger books the line under the account the alias names, not as typed.
    await fs.writeFile(main(), `alias Assets:Checking=Assets:Bank\n${JOURNAL}`);
    await push('test-user');
    const compiled = compileRecurringPostings([
      row('Expenses:Rent', '900', 'KIRT'),
      row('Assets:Checking', '', ''),
      row('Assets:Wallet', '200', 'KIRT'),
    ]);
    if (!compiled.ok) throw new Error(compiled.error);
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings: compiled.postings },
      '2026-02-01'
    );
    expect(result.ok).toBe(true);
    expect(await saved()).toEqual([
      { account: 'Expenses:Rent', amount: '900', currency: 'KIRT' },
      { account: 'Assets:Checking', amount: '', currency: '' },
      { account: 'Assets:Wallet', amount: '-200', currency: 'KIRT' },
    ]);
  });

  it("refuses the save with ledger's own message when it cannot read the journal", async () => {
    const broken = `${JOURNAL}\n2026-01-03 Hand edit\n    Expenses:Food  5 Kirt\n    Assets:Bank   -4 Kirt\n`;
    await fs.writeFile(main(), broken);
    await push('test-user');
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings: splitBill('900', '200') },
      '2026-02-01'
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.formError).toMatch(
      /^Ledger rejected the entry: .*does not balance/s
    );
    expect(result.formError).not.toContain(dir());
    expect(await fs.readFile(main(), 'utf-8')).toBe(broken);
  });

  it('refuses the save with the guard message when the journal includes a file outside its folder', async () => {
    const reaching = `include /etc/passwd\n${JOURNAL}`;
    await fs.writeFile(main(), reaching);
    await push('test-user');
    const result = await service.addRecurring(
      'test-user',
      { schedule, postings: splitBill('900', '200') },
      '2026-02-01'
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.formError).toMatch(/^main\.ledger, line 1: /);
    expect(result.formError).toContain(
      'includes a file outside your journal folder'
    );
    expect(await fs.readFile(main(), 'utf-8')).toBe(reaching);
  });

  it('leaves a salary deduction larger than the income as it was', async () => {
    const result = await service.addRecurring(
      'test-user',
      {
        schedule,
        postings: [
          { account: 'Income:Salary', amount: '-500', currency: 'KIRT' },
          { account: 'Assets:Bank', amount: '', currency: '' },
          { account: 'Expenses:Tax', amount: '600', currency: 'KIRT' },
        ],
      },
      '2026-02-01'
    );
    expect(result.ok).toBe(true);
  });
});
