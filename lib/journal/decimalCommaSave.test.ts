import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { TransactionDraft } from '@/lib/transactions/schema';

// Rebuilds the price file through the app's own database, not the test's.
vi.mock('@/lib/prices/firstRead', () => ({
  rebuildPriceDbOnFirstRead: async () => {},
}));

const UID = '01HZX5G5KJDS9HQRYK8E5T0DJC';
const USER = 'test-user';

const lunch = (...postings: string[]): string =>
  ['2026-12-01 Lunch', `    ; :uid: ${UID}`, ...postings, ''].join('\n');

const inDecimalComma = (entry: string): string => `--decimal-comma\n\n${entry}`;

describe('saving an entry by its decimal mark', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  let file: string;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-decimal-comma-save-');
    await ctx.insertUser(USER, 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    file = path.join(getJournalDir(USER), 'main.ledger');
    await fs.mkdir(path.dirname(file), { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const store = async (journal: string) => {
    await fs.writeFile(file, journal);
    await push(USER);
  };

  const edit = (
    journal: string,
    change: (draft: TransactionDraft) => TransactionDraft,
    editedInRaw = false
  ) => {
    const [entry] = parseJournalFile('main.ledger', journal);
    return service.editTransaction(USER, {
      kind: 'edit',
      uid: UID,
      expectedFingerprint: entry.fingerprint!,
      draft: change(entry.toWire('edit')),
      editedInRaw,
    });
  };

  const renamePayee = (draft: TransactionDraft): TransactionDraft => ({
    ...draft,
    payee: 'Dinner',
  });

  it.each([
    ['an amount', '    Expenses:Food  87,75 USD', false],
    ['an amount, from Raw', '    Expenses:Food  87,75 USD', true],
    ['a cost', '    Assets:Euro  80 EUR @@ 87,75 USD', false],
  ])(
    'refuses a payee edit of an entry with a decimal comma in %s',
    async (_name, posting, editedInRaw) => {
      const journal = inDecimalComma(lunch(posting, '    Assets:Bank'));
      await store(journal);

      const result = await edit(journal, renamePayee, editedInRaw);

      expect(await fs.readFile(file, 'utf-8')).toBe(journal);
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringMatching(/read-only/i),
      });
    }
  );

  // ledger reads the point as a thousands mark there: 1.234 is 1234.
  it('refuses a point typed into an entry of a decimal-comma journal', async () => {
    const journal = inDecimalComma(
      lunch('    Expenses:Food  10 USD', '    Assets:Bank')
    );
    await store(journal);

    const result = await edit(journal, (draft) => ({
      ...draft,
      postings: draft.postings.map((posting, index) =>
        index === 0 ? { ...posting, amount: '1.234' } : posting
      ),
    }));

    expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    expect(result.ok).toBe(false);
  });

  it('refuses a new entry with a point in a decimal-comma journal', async () => {
    const journal = inDecimalComma(
      lunch('    Expenses:Food  10 USD', '    Assets:Bank')
    );
    await store(journal);

    const result = await service.addTransaction(USER, {
      date: '2026-12-02',
      payee: 'Coffee',
      status: 'none',
      postings: [
        { account: 'Expenses:Food', amount: '1.234', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
      ],
    });

    expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    expect(result.ok).toBe(false);
  });

  it.each([
    ['7,025 Kirt', '7025'],
    ['87,701.406 Kirt', '87701.406'],
  ])(
    'saves %s in a point journal with its value unchanged',
    async (amount, quantity) => {
      const journal = lunch(`    Expenses:Food  ${amount}`, '    Assets:Bank');
      await store(journal);

      expect(await edit(journal, renamePayee)).toEqual({ ok: true });

      const saved = await fs.readFile(file, 'utf-8');
      expect(saved).toContain('Dinner');
      for (const text of [journal, saved]) {
        await withLedgerJournal(text, async (run) => {
          expect(
            await run([
              'register',
              'Expenses:Food',
              '--format',
              '%(quantity(scrub(amount)))|%(commodity(scrub(amount)))\n',
            ])
          ).toBe(`${quantity}|Kirt\n`);
        });
      }
    }
  );

  // ledger reads `87,75` as a decimal in any journal.
  it('refuses a payee edit of 87,75 in a journal without the option', async () => {
    const journal = lunch('    Expenses:Food  87,75 USD', '    Assets:Bank');
    await store(journal);

    const result = await edit(journal, renamePayee);

    expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses a new recurring entry and budget line with a point', async () => {
    const journal = inDecimalComma(
      lunch('    Expenses:Food  10 USD', '    Assets:Bank')
    );
    await store(journal);
    const draft = {
      schedule: { unit: 'month', count: 1, anchor: '2026-01-05' },
      postings: [
        { account: 'Expenses:Food', amount: '1.234', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
      ],
    };

    const refusal = {
      ok: false,
      formError: expect.stringContaining('1.234'),
    };
    expect(await service.addRecurring(USER, draft, '2026-07-16')).toMatchObject(
      refusal
    );
    expect(await service.addBudget(USER, draft)).toMatchObject(refusal);
    expect(await fs.readFile(file, 'utf-8')).toBe(journal);
  });

  // Both write the rule back from its parsed amounts.
  it.each(['87,75', '1.234,50', '1,234'])(
    'refuses to post or skip a recurring entry of %s',
    async (amount) => {
      const journal = inDecimalComma(
        [
          '~ every 1 months from 2026/01/05',
          `    ; :uid: ${UID}`,
          '    ; :handled: 2026-06-05',
          `    Expenses:Food  ${amount} USD`,
          '    Assets:Bank',
          '',
        ].join('\n')
      );
      await store(journal);
      const [rule] = await service.listRecurring(USER);
      const occurrence = {
        uid: UID,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      };

      for (const result of [
        await service.postRecurringOccurrence(USER, occurrence),
        await service.skipRecurringOccurrence(USER, occurrence),
      ]) {
        expect(result).toMatchObject({
          ok: false,
          message: expect.stringMatching(/read-only/i),
        });
      }
      expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    }
  );

  it('finds the option in an included file, and only as an option line', async () => {
    const included = path.join(path.dirname(file), 'options.ledger');
    await fs.writeFile(included, '--decimal-comma\n');
    await store('include options.ledger\n');
    expect(await service.usesDecimalComma(USER)).toBe(true);
    await fs.writeFile(included, '; --decimal-comma\n--strict\n');
    await push(USER);
    expect(await service.usesDecimalComma(USER)).toBe(false);
    // Every save refuses such a journal already.
    await store('--decimal-comma\ninclude /etc/passwd\n');
    expect(await service.usesDecimalComma(USER)).toBe(false);
  });

  it('ignores an option inside a comment block', async () => {
    await store('comment\n--decimal-comma\nend comment\n');
    expect(await service.usesDecimalComma(USER)).toBe(false);
  });

  // The local folder is only a cache, and is empty after a deploy.
  it('finds the option of a stored journal not yet on local disk', async () => {
    await store('--decimal-comma\n');
    await fs.rm(getJournalDir(USER), { recursive: true });
    expect(await service.usesDecimalComma(USER)).toBe(true);
  });
});
