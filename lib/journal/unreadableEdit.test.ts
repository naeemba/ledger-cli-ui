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

const UID = '01HZX5G5KJDS9HQRYK8E5T0DJC';
const USER = 'test-user';

// The posting each entry holds that the parser cannot read, so the parsed
// transaction, and every draft an editor builds from it, leaves it out.
const UNREADABLE = {
  'an inline posting comment': '    Expenses:Tip  0 KIRT  ; note',
  'an amount with an assertion':
    '    Assets:Bank  -649 Kirt = 15,124.1064 Kirt',
};

describe('editing an entry with a line the parser cannot read', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-unreadable-edit-');
    await ctx.insertUser(USER, 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  for (const [name, line] of Object.entries(UNREADABLE)) {
    it(`refuses ${name} and leaves the journal as it was`, async () => {
      const journal = [
        '2026-12-01 Lunch',
        `    ; :uid: ${UID}`,
        '    Expenses:Food  649 KIRT',
        '    Assets:Cash  -649 KIRT',
        line,
        '',
      ].join('\n');
      const file = path.join(getJournalDir(USER), 'main.ledger');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, journal);
      await push(USER);

      // Saved unchanged, the way either edit surface submits it.
      const [lunch] = parseJournalFile('main.ledger', journal);
      const result = await service.editTransaction(USER, {
        kind: 'edit',
        uid: UID,
        expectedFingerprint: lunch.fingerprint!,
        draft: lunch.toWire('edit'),
      });

      expect(result).toEqual({
        ok: false,
        reason: 'invalid',
        message:
          `This entry has a line the editor cannot read: "${line.trim()}". ` +
          'Saving it here would delete that line, so change it in the journal file.',
      });
      expect(await fs.readFile(file, 'utf-8')).toBe(journal);
    });

    // Delete is the way out until the parser reads the line: delete the
    // entry, then add it again.
    it(`deletes an entry with ${name}, exactly its own lines`, async () => {
      const before = [
        '2026-11-30 Breakfast',
        '    Expenses:Food  5 KIRT',
        '    Assets:Cash',
      ];
      const lunch = [
        '2026-12-01 Lunch',
        `    ; :uid: ${UID}`,
        '    Expenses:Food  649 KIRT',
        '    Assets:Cash  -649 KIRT',
        line,
      ];
      const after = [
        '2026-12-02 Dinner',
        '    Expenses:Food  7 KIRT',
        '    Assets:Cash',
        '',
      ];
      const journal = [...before, '', ...lunch, '', ...after].join('\n');
      const file = path.join(getJournalDir(USER), 'main.ledger');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, journal);
      await push(USER);

      const parsed = parseJournalFile('main.ledger', journal);
      const entry = parsed.find((transaction) => transaction.uid === UID)!;
      const result = await service.deleteTransaction(USER, {
        kind: 'delete',
        uid: UID,
        expectedFingerprint: entry.fingerprint!,
      });

      expect(result.ok).toBe(true);
      expect(await fs.readFile(file, 'utf-8')).toBe(
        [...before, '', ...after].join('\n')
      );
    });
  }
});
