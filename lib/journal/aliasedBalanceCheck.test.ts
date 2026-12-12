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
import type { Posting } from '@/lib/transactions/posting';

const UID = '01M9KMF7ES6HJ641KREJV9MFNT';
const USER = 'test-user';

// The owner's price file, which the journal does not include: every read
// loads it beside the journal, and with it `Kirt` and `KIRT` are one
// commodity.
const PRICE_DB = 'commodity KIRT\n    alias Kirt\n';

// The bank holds 15,773.1064 written `Kirt` and 61,203.68 written `KIRT`:
// 76,976.7864 KIRT in all, 36,976.7864 once 40,000 leaves.
const OPENING = [
  '2026/12/01 Opening',
  '    Assets:Bank  15,773.1064 Kirt',
  '    Equity:Opening',
  '',
  '2026/12/02 Salary',
  '    Assets:Bank  61,203.68 KIRT',
  '    Income:Salary',
  '',
].join('\n');

const TO_SAMIN = [
  '2026/12/10 to Samin',
  `    ; :uid: ${UID}`,
  '    Expenses:Gift  40,000 KIRT',
  '    Assets:Bank  -40,000 KIRT = 36,976.7864 Kirt',
];

// What loadTransactionForEdit hands either edit surface: the entry with its
// commodities renamed to the names ledger prints.
const ALIASES = new Map([['Kirt', 'KIRT']]);

const transfer = (bank: Posting) => ({
  date: '2026-12-10',
  payee: 'to Samin',
  status: 'none',
  postings: [
    { account: 'Expenses:Gift', amount: '40000', currency: 'KIRT' },
    bank,
  ],
});

describe('a balance check on a commodity the owner aliases', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  let main: string;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-aliased-balance-check-');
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

  const writeMain = async (entry: string[] = []) => {
    const journal = ['include opening.ledger', '', ...entry, ''].join('\n');
    await fs.writeFile(main, journal);
    await push(USER);
    return journal;
  };

  describe('added', () => {
    it('saves a correct check spelled the way the price file declares it', async () => {
      await writeMain();
      const result = await service.addTransaction(
        USER,
        transfer({
          account: 'Assets:Bank',
          amount: '-40000',
          currency: 'KIRT',
          assertion: { amount: '36976.7864', currency: 'KIRT' },
        })
      );
      expect(result).toMatchObject({ ok: true });
    });

    // Mixed spellings name one commodity, so they cannot make a wrong
    // check pass either way round.
    for (const [posting, check] of [
      ['Kirt', 'KIRT'],
      ['KIRT', 'Kirt'],
    ]) {
      it(`refuses a wrong check spelled ${check} on a ${posting} posting`, async () => {
        const journal = await writeMain();
        const result = await service.addTransaction(
          USER,
          transfer({
            account: 'Assets:Bank',
            amount: '-40000',
            currency: posting,
            assertion: { amount: '36976', currency: check },
          })
        );
        expect(result).toMatchObject({
          ok: false,
          reason: 'parse-failed',
          formError: expect.stringMatching(/Balance assertion off/),
        });
        expect(await fs.readFile(main, 'utf-8')).toBe(journal);
      });
    }
  });

  describe('edited', () => {
    const save = async (
      journal: string,
      change: (postings: Posting[]) => Posting[] = (postings) => postings,
      editedInRaw = false
    ) => {
      const entry = parseJournalFile(main, journal).find(
        (transaction) => transaction.uid === UID
      )!;
      const draft = entry.withCommodityNames(ALIASES).toWire('edit');
      return service.editTransaction(USER, {
        kind: 'edit',
        uid: UID,
        expectedFingerprint: entry.fingerprint!,
        editedInRaw,
        draft: { ...draft, postings: change(draft.postings) },
      });
    };

    const onBank =
      (change: (posting: Posting) => Posting) => (postings: Posting[]) =>
        postings.map((posting) =>
          posting.account === 'Assets:Bank' ? change(posting) : posting
        );

    it('saves a correct check added to the entry', async () => {
      const journal = await writeMain(
        TO_SAMIN.map((line) => line.replace(/ = .*/, ''))
      );
      const result = await save(
        journal,
        onBank((posting) => ({
          ...posting,
          assertion: { amount: '36976.7864', currency: 'KIRT' },
        }))
      );
      expect(result).toEqual({ ok: true });
      expect(await fs.readFile(main, 'utf-8')).toMatch(/= KIRT 36976\.7864$/m);
    });

    it('refuses a genuinely wrong check, leaving the file as it was', async () => {
      const journal = await writeMain(
        TO_SAMIN.map((line) => line.replace(/ = .*/, ''))
      );
      const result = await save(
        journal,
        onBank((posting) => ({
          ...posting,
          assertion: { amount: '36976', currency: 'KIRT' },
        }))
      );
      expect(result).toMatchObject({
        ok: false,
        reason: 'parse-failed',
        message: expect.stringMatching(/Balance assertion off/),
      });
      expect(await fs.readFile(main, 'utf-8')).toBe(journal);
    });

    it('saves the entry unchanged from a typed form', async () => {
      const journal = await writeMain(TO_SAMIN);
      expect(await save(journal)).toEqual({ ok: true });
    });

    it('saves a Raw edit that keeps the check', async () => {
      const journal = await writeMain(TO_SAMIN);
      const result = await save(
        journal,
        (postings) =>
          postings.map((posting) => ({ ...posting, comment: 'gift' })),
        true
      );
      expect(result).toEqual({ ok: true });
      expect(await fs.readFile(main, 'utf-8')).toMatch(/= KIRT 36976\.7864/);
    });

    it('refuses moving the checked line to another account', async () => {
      const journal = await writeMain(TO_SAMIN);
      const result = await save(
        journal,
        onBank((posting) => ({ ...posting, account: 'Assets:Cash' }))
      );
      expect(result).toMatchObject({
        ok: false,
        message:
          'This line has a balance check (Assets:Bank = KIRT 36976.7864); keep its account, or remove the check in Raw and save before changing or removing the line',
      });
      expect(await fs.readFile(main, 'utf-8')).toBe(journal);
    });
  });
});
