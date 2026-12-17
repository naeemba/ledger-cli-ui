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
const TO_SAMIN_UNCHECKED = TO_SAMIN.map((line) => line.replace(/ = .*/, ''));

// What loadTransactionForEdit hands either edit surface: the entry with its
// commodities renamed to the names ledger prints.
const ALIASES = new Map([['Kirt', 'KIRT']]);

// A new transfer whose bank line, spelled `currency`, checks `check`.
const transfer = (currency: string, check: Posting['assertion']) => ({
  date: '2026-12-10',
  payee: 'to Samin',
  status: 'none',
  postings: [
    { account: 'Expenses:Gift', amount: '40000', currency: 'KIRT' },
    { account: 'Assets:Bank', amount: '-40000', currency, assertion: check },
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
        transfer('KIRT', { amount: '36976.7864', currency: 'KIRT' })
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
          transfer(posting, { amount: '36976', currency: check })
        );
        expect(result).toMatchObject({
          ok: false,
          reason: 'parse-failed',
          formError: expect.stringContaining(
            `would break the balance check on 2026-12-10 to Samin (Assets:Bank): expected 36,976 ${check}, would be 36,976.7864 KIRT`
          ),
        });
        expect(await fs.readFile(main, 'utf-8')).toBe(journal);
      });
    }
  });

  describe('edited', () => {
    const save = async (
      journal: string,
      change: (postings: Posting[]) => Posting[] = (postings) => postings,
      { editedInRaw = false } = {}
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

    const checkingBank = (amount: string) =>
      onBank((posting) => ({
        ...posting,
        assertion: { amount, currency: 'KIRT' },
      }));

    it('saves a correct check added to the entry', async () => {
      const journal = await writeMain(TO_SAMIN_UNCHECKED);
      expect(await save(journal, checkingBank('36976.7864'))).toEqual({
        ok: true,
      });
      expect(await fs.readFile(main, 'utf-8')).toMatch(/= KIRT 36976\.7864$/m);
    });

    it('refuses a genuinely wrong check, leaving the file as it was', async () => {
      const journal = await writeMain(TO_SAMIN_UNCHECKED);
      expect(await save(journal, checkingBank('36976'))).toMatchObject({
        ok: false,
        reason: 'parse-failed',
        message: expect.stringContaining(
          'would break the balance check on 2026-12-10 to Samin (Assets:Bank): expected 36,976 KIRT, would be 36,976.7864 KIRT'
        ),
      });
      expect(await fs.readFile(main, 'utf-8')).toBe(journal);
    });

    it('saves the entry unchanged from a typed form', async () => {
      const journal = await writeMain(TO_SAMIN);
      expect(await save(journal)).toEqual({ ok: true });
      expect(await fs.readFile(main, 'utf-8')).toBe(journal);
    });

    it('saves a Raw edit that keeps the check', async () => {
      const journal = await writeMain(TO_SAMIN);
      const result = await save(
        journal,
        (postings) =>
          postings.map((posting) => ({ ...posting, comment: 'gift' })),
        { editedInRaw: true }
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
        message: expect.stringMatching(
          /^This line has a balance check \(Assets:Bank = KIRT 36976\.7864\); keep its account/
        ),
      });
      expect(await fs.readFile(main, 'utf-8')).toBe(journal);
    });
  });

  // Every other save verifies the whole journal, whose check reads only with
  // the price file's alias loaded.
  describe('beside an unrelated save', () => {
    const OTHER_UID = '01M9KMF7ES6HJ641KREJV9MFNV';
    const RULE_UID = '01M9KMF7ES6HJ641KREJV9MFNW';

    it('deletes another entry', async () => {
      const journal = await writeMain([
        ...TO_SAMIN,
        '',
        '2026/12/11 Lunch',
        `    ; :uid: ${OTHER_UID}`,
        '    Expenses:Food  100 KIRT',
        '    Assets:Cash',
      ]);
      const other = parseJournalFile(main, journal).find(
        (transaction) => transaction.uid === OTHER_UID
      )!;
      const result = await service.deleteTransaction(USER, {
        kind: 'delete',
        uid: OTHER_UID,
        expectedFingerprint: other.fingerprint!,
      });
      expect(result).toEqual({ ok: true });
      expect(await fs.readFile(main, 'utf-8')).not.toContain('Lunch');
    });

    it('posts a recurring occurrence', async () => {
      await writeMain([
        ...TO_SAMIN,
        '',
        '~ every 1 months from 2026/11/15',
        `    ; :uid: ${RULE_UID}`,
        '    ; :handled: 2026-11-15',
        '    ; Rent',
        '    Expenses:Rent  900 KIRT',
        '    Assets:Cash  -900 KIRT',
      ]);
      const [rule] = await service.listRecurring(USER);
      const result = await service.postRecurringOccurrence(USER, {
        uid: RULE_UID,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-12-15',
        today: '2026-12-16',
      });
      expect(result).toEqual({ ok: true });
      expect(await fs.readFile(main, 'utf-8')).toContain('2026-12-15 Rent');
    });
  });
});
