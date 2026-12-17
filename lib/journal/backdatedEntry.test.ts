import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getJournalDir, PRICE_DB_NAME } from './layout';
import { parseJournalFile } from './parser';
import { JournalRepository } from './repository';
import { JournalService } from './service';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import type { TransactionJSON as Draft } from '@/lib/transactions/model';

const USER = 'test-user';
const GROCERIES = '01M9KMF7ES6HJ641KREJV9MFNA';
const COFFEE = '01M9KMF7ES6HJ641KREJV9MFNB';
const BANK = 'Assets:Bank:Blubank';

// With the owner's price file, `Kirt` and `KIRT` are one commodity.
const PRICE_DB = 'commodity KIRT\n    alias Kirt\n';
const OPENING = [
  '2026/12/01 Opening',
  `    ${BANK}  100 Kirt`,
  '    Assets:Wallet  50 USD',
  '    Equity:Opening  -100 KIRT',
  '    Equity:Opening  -50 USD',
  '',
].join('\n');

// The bank holds 90 KIRT after the groceries and 87 after the coffee, until
// a 2 KIRT bill dated 12/13 makes the coffee's true balance 85.
const MAIN = [
  'include opening.ledger',
  '',
  '2026/12/10 Groceries',
  `    ; :uid: ${GROCERIES}`,
  '    Expenses:Food  10 Kirt',
  `    ${BANK}  -10 Kirt`,
  '',
  'P 2026/12/12 KIRT 0.0001 USD',
  '',
  '2026/12/16 Coffee',
  `    ; :uid: ${COFFEE}`,
  '    Expenses:Food  3 KIRT',
  `    ${BANK}  -3 KIRT`,
  '',
].join('\n');

const expense = (date: string, payee: string, amount: string) => ({
  date,
  payee,
  status: 'none',
  postings: [
    { account: 'Expenses:Bills', amount, currency: 'KIRT' },
    { account: BANK, amount: `-${amount}`, currency: 'KIRT' },
  ],
});

describe('a back-dated entry', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  let main: string;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-backdated-entry-');
    await ctx.insertUser(USER, 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    const dir = getJournalDir(USER);
    main = path.join(dir, 'main.ledger');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, PRICE_DB_NAME), PRICE_DB);
    await fs.writeFile(path.join(dir, 'opening.ledger'), OPENING);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const writeMain = async (journal = MAIN) => {
    await fs.writeFile(main, journal);
    await push(USER);
    return journal;
  };
  const readMain = () => fs.readFile(main, 'utf-8');

  // The bank register in file order (no --sort): the order ledger checks
  // balance assertions in. The price file goes first, as every read loads it.
  const bankRegister = async () =>
    withLedgerJournal(
      `include ${PRICE_DB_NAME}\ninclude journal.ledger\n`,
      async (run) =>
        (
          await run(['reg', BANK, '--format', '%(payee)|%(display_total)\n'])
        ).trim(),
      {
        [PRICE_DB_NAME]: PRICE_DB,
        'opening.ledger': OPENING,
        'journal.ledger': await readMain(),
      }
    );

  const edit = async (uid: string, change: (draft: Draft) => Draft) => {
    const entry = parseJournalFile(main, await readMain()).find(
      (transaction) => transaction.uid === uid
    )!;
    return service.editTransaction(USER, {
      kind: 'edit',
      uid,
      expectedFingerprint: entry.fingerprint!,
      draft: change(entry.toWire('edit')),
    });
  };
  const checkBank = (amount: string) => (draft: Draft) => ({
    ...draft,
    postings: draft.postings.map((posting) =>
      posting.account === BANK
        ? { ...posting, assertion: { amount, currency: 'KIRT' } }
        : posting
    ),
  });

  it('goes between its neighbours, and a true check after it then saves', async () => {
    await writeMain();
    const bill = expense('2026-12-13', 'unknown bill', '2');
    expect(await service.addTransaction(USER, bill)).toMatchObject({
      ok: true,
    });
    expect(await bankRegister()).toBe(
      [
        'Opening|100 KIRT',
        'Groceries|90 KIRT',
        'unknown bill|88 KIRT',
        'Coffee|85 KIRT',
      ].join('\n')
    );
    // The price directive between the neighbours keeps its place; the entry
    // goes right before the first one dated after it.
    expect(await readMain()).toMatch(
      /Groceries[\s\S]*\nP 2026\/12\/12 KIRT 0.0001 USD\n\n2026-12-13 unknown bill\n[\s\S]*\n\n2026\/12\/16 Coffee/
    );
    expect(await edit(COFFEE, checkBank('85'))).toEqual({ ok: true });
  });

  it('goes after the entries already on its date', async () => {
    await writeMain();
    await service.addTransaction(USER, expense('2026-12-10', 'same day', '2'));
    expect(await bankRegister()).toMatch(/Groceries.*\nsame day.*\nCoffee/);
  });

  it('is appended when it is the latest', async () => {
    const before = await writeMain();
    await service.addTransaction(USER, expense('2026-12-20', 'latest', '2'));
    const after = await readMain();
    expect(after.startsWith(`${before}\n2026-12-20 latest\n`)).toBe(true);
    expect(await bankRegister()).toMatch(/Coffee.*\nlatest\|85 KIRT$/);
  });

  it('goes in date order when duplicated with an earlier date', async () => {
    await writeMain();
    const coffee = parseJournalFile(main, MAIN).find(
      (transaction) => transaction.uid === COFFEE
    )!;
    const copy = { ...coffee.toWire('create'), date: '2026-12-05' };
    expect(await service.addTransaction(USER, copy)).toMatchObject({
      ok: true,
    });
    expect(await bankRegister()).toBe(
      [
        'Opening|100 KIRT',
        'Coffee|97 KIRT',
        'Groceries|87 KIRT',
        'Coffee|84 KIRT',
      ].join('\n')
    );
    // After the include, before the first later entry.
    expect(await readMain()).toMatch(/^include opening.ledger\n\n2026-12-05/);
  });

  it('moves when an edit changes its date', async () => {
    await writeMain();
    const moved = await edit(COFFEE, (draft) => ({
      ...draft,
      date: '2026-12-08',
    }));
    expect(moved).toEqual({ ok: true });
    expect(await bankRegister()).toBe(
      ['Opening|100 KIRT', 'Coffee|97 KIRT', 'Groceries|87 KIRT'].join('\n')
    );
    expect(await readMain()).toMatch(/P 2026\/12\/12 KIRT 0.0001 USD\n$/);
  });

  it('stays put, every other byte as it was, when an edit keeps its date', async () => {
    await writeMain();
    await edit(GROCERIES, (draft) => ({ ...draft, payee: 'Market' }));
    const after = await readMain();
    const entry = parseJournalFile(main, after).find(
      (transaction) => transaction.uid === GROCERIES
    )!;
    expect(entry).toMatchObject({ payee: 'Market', startLine: 3 });
    const outside = (text: string, start: number, end: number) => {
      const lines = text.split('\n');
      lines.splice(start - 1, end - start + 1);
      return lines;
    };
    expect(outside(after, entry.startLine, entry.endLine)).toEqual(
      outside(MAIN, 3, 6)
    );
  });

  it('is refused, the file unchanged, when it breaks a later check', async () => {
    const journal = await writeMain(
      MAIN.replace(`${BANK}  -3 KIRT`, `${BANK}  -3 KIRT = 87 KIRT`)
    );
    const result = await service.addTransaction(
      USER,
      expense('2026-12-13', 'unknown bill', '2')
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'parse-failed',
      formError:
        'Ledger rejected the new transaction: would break the balance check on 2026-12-16 Coffee (Assets:Bank:Blubank): expected 87 KIRT, would be 85 KIRT',
    });
    expect(await readMain()).toBe(journal);
  });

  it('is refused naming the check, when an edit breaks a later check', async () => {
    const journal = await writeMain(
      MAIN.replace(`${BANK}  -3 KIRT`, `${BANK}  -3 KIRT = 87 KIRT`)
    );
    const result = await edit(GROCERIES, (draft) => ({
      ...draft,
      postings: draft.postings.map((posting) => ({
        ...posting,
        amount: posting.amount.replace('10', '12'),
      })),
    }));
    expect(result).toMatchObject({
      ok: false,
      message:
        'Ledger rejected the edit: would break the balance check on 2026-12-16 Coffee (Assets:Bank:Blubank): expected 87 KIRT, would be 85 KIRT',
    });
    expect(await readMain()).toBe(journal);
  });
});
