import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getJournalDir } from './layout';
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

const UID = '01HZX5G5KJDS9HQRYK8E5T0DJC';
const USER = 'test-user';

const OPENING = [
  '2026/12/01 Opening',
  '    Assets:Bank  15,773.1064 Kirt',
  '    Assets:Cash  100 KIRT',
  '    Assets:Crypto:Tangem:First  1.03 BTC',
  '    Equity:Opening',
  '',
];

// The owner's transfer between wallets: two balance assignments, and a fee
// ledger infers from them.
const MOVE_BTC = [
  '2026/12/06 move BTC to Tangem Third',
  `    ; :uid: ${UID}`,
  '    Assets:Crypto:Tangem:First  = 0 BTC',
  '    Assets:Crypto:Tangem:Third  = 1.02943231 BTC',
  '    Expenses:Fees',
];

const PAY_RENT = [
  '2026/12/02 Rent',
  `    ; :uid: ${UID}`,
  '    Expenses:Rent  649 Kirt',
  '    Assets:Bank  -649 Kirt = 15,124.1064 Kirt',
];

const LUNCH = [
  '2026/12/02 Lunch',
  `    ; :uid: ${UID}`,
  '    Expenses:Food  10 KIRT',
  '    Assets:Cash  -10 KIRT  ; :paid:',
];

describe('saving an entry whose postings carry comments, assertions or assignments', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  let file: string;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-posting-annotations-edit-');
    await ctx.insertUser(USER, 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    file = path.join(getJournalDir(USER), 'main.ledger');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const writeJournal = async (entry: string[]) => {
    const journal = [...OPENING, ...entry, ''].join('\n');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, journal);
    await push(USER);
    return journal;
  };

  // Saves the entry as an edit surface submits it, with `payee` changed when
  // given.
  const save = async (journal: string, payee?: string) => {
    const entry = parseJournalFile('main.ledger', journal).find(
      (transaction) => transaction.uid === UID
    )!;
    const draft = entry.toWire('edit');
    return service.editTransaction(USER, {
      kind: 'edit',
      uid: UID,
      expectedFingerprint: entry.fingerprint!,
      draft: payee === undefined ? draft : { ...draft, payee },
    });
  };

  const ledger = (journal: string, args: string[]) =>
    withLedgerJournal(journal, (run) => run(args));

  for (const [name, entry] of Object.entries({
    'a balance assertion': PAY_RENT,
    'a tag in a posting comment': LUNCH,
    'balance assignments': MOVE_BTC,
  })) {
    it(`writes ${name} back byte-identical when saved unchanged`, async () => {
      const journal = await writeJournal(entry);
      expect(await save(journal)).toEqual({ ok: true });
      expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    });
  }

  it('keeps a balance assertion on its posting through an edit', async () => {
    const journal = await writeJournal(PAY_RENT);
    expect(await save(journal, 'Rent December')).toEqual({ ok: true });

    const saved = await fs.readFile(file, 'utf-8');
    expect(saved).toMatch(/ {4}Assets:Bank +Kirt -649 = Kirt 15124\.1064$/m);
    // A wrong balance fails the assertion, so ledger still checks it.
    await expect(
      ledger(saved.replace('15124.1064', '15124'), ['bal'])
    ).rejects.toThrow(/Balance assertion off/);
  });

  it('refuses an edit that blanks a checked amount, leaving the file as it was', async () => {
    const journal = await writeJournal(PAY_RENT);
    const entry = parseJournalFile('main.ledger', journal).find(
      (transaction) => transaction.uid === UID
    )!;
    const draft = entry.toWire('edit');
    const result = await service.editTransaction(USER, {
      kind: 'edit',
      uid: UID,
      expectedFingerprint: entry.fingerprint!,
      draft: {
        ...draft,
        postings: draft.postings.map((posting) =>
          posting.account === 'Assets:Bank'
            ? { ...posting, amount: '', currency: '' }
            : posting
        ),
      },
    });
    expect(result).toMatchObject({
      ok: false,
      message:
        'This line has a balance check (= Kirt 15124.1064); give it an amount or remove the check in Raw',
    });
    expect(await fs.readFile(file, 'utf-8')).toBe(journal);
  });

  it('keeps a tag in a posting comment on that posting through an edit', async () => {
    const journal = await writeJournal(LUNCH);
    const tagged = (text: string) =>
      ledger(text, ['reg', 'tag(paid)', '--format', '%(account)\n']);
    expect(await tagged(journal)).toBe('Assets:Cash\n');

    expect(await save(journal, 'Lunch out')).toEqual({ ok: true });
    expect(await tagged(await fs.readFile(file, 'utf-8'))).toBe(
      'Assets:Cash\n'
    );
  });

  it('keeps both assignments through an edit, so ledger infers the same fee', async () => {
    const journal = await writeJournal(MOVE_BTC);
    const fee = (text: string) =>
      ledger(text, ['bal', 'Expenses:Fees', '--format', '%(display_total)\n']);
    const before = await fee(journal);
    expect(before.trim()).toBe('0.00056769 BTC');

    expect(await save(journal, 'Move BTC to Tangem Third')).toEqual({
      ok: true,
    });
    expect(await fee(await fs.readFile(file, 'utf-8'))).toBe(before);
  });
});
