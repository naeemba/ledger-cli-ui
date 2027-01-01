import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getJournalDir } from './layout';
import { JournalRepository } from './repository';
import { JournalService } from './service';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { formatPosting } from '@/lib/transactions/schema';

describe('JournalService.addRecurring (structured schedule)', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-recurring-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    await fs.mkdir(getJournalDir('test-user'), { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('serializes the schedule and initializes :handled: to the last occurrence before today', async () => {
    const result = await service.addRecurring(
      'test-user',
      {
        schedule: { unit: 'month', count: 1, anchor: '2026-01-05' },
        note: 'Netflix',
        postings: [
          { account: 'Expenses:Netflix', amount: '15', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
      '2026-07-16'
    );
    expect(result.ok).toBe(true);
    const text = await fs.readFile(
      path.join(getJournalDir('test-user'), 'main.ledger'),
      'utf-8'
    );
    expect(text).toContain('~ every 1 months from 2026/01/05');
    expect(text).toContain('; :handled: 2026-07-05');
  });

  it('omits :handled: for a future anchor (no backlog either way)', async () => {
    const result = await service.addRecurring(
      'test-user',
      {
        schedule: { unit: 'month', count: 1, anchor: '2026-09-05' },
        postings: [
          { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
      '2026-07-16'
    );
    expect(result.ok).toBe(true);
    const text = await fs.readFile(
      path.join(getJournalDir('test-user'), 'main.ledger'),
      'utf-8'
    );
    expect(text).toContain('~ every 1 months from 2026/09/05');
    expect(text).not.toContain(':handled:');
  });

  it('rejects a draft without a schedule', async () => {
    const result = await service.addRecurring(
      'test-user',
      { period: 'Monthly', postings: [] },
      '2026-07-16'
    );
    expect(result.ok).toBe(false);
  });
});

describe('JournalService.postRecurringOccurrence / skipRecurringOccurrence', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-recurring-occurrence-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    await fs.mkdir(getJournalDir('test-user'), { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const seedRule = async (userId: string, handled?: string) => {
    const block = [
      '~ every 1 months from 2026/01/05',
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
      ...(handled ? [`    ; :handled: ${handled}`] : []),
      '    ; Netflix',
      '    Expenses:Netflix                            USD 15',
      '    Assets:Checking                             USD -15',
      '',
    ].join('\n');
    await fs.writeFile(path.join(getJournalDir(userId), 'main.ledger'), block);
    await push(userId);
    const rules = await service.listRecurring(userId);
    return rules[0];
  };

  describe('postRecurringOccurrence', () => {
    it('writes the transaction, tags provenance, and advances :handled:', async () => {
      const rule = await seedRule('test-user', '2026-06-05');
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(true);
      const text = await fs.readFile(
        path.join(getJournalDir('test-user'), 'main.ledger'),
        'utf-8'
      );
      expect(text).toContain('2026-07-05 Netflix');
      expect(text).toContain('; :recurring: 01HZX5G5KJDS9HQRYK8E5T0DJC');
      expect(text).toContain('; :handled: 2026-07-05');
      expect(text).not.toContain('; :handled: 2026-06-05');
    });

    it('posts a past occurrence in date order, above the rule it advances', async () => {
      const file = path.join(getJournalDir('test-user'), 'main.ledger');
      const entry = (date: string, payee: string) => [
        `${date} ${payee}`,
        '    Expenses:Food  5 USD',
        '    Assets:Checking',
        '',
      ];
      await fs.writeFile(
        file,
        [
          ...entry('2026/07/01', 'Early'),
          ...entry('2026/07/10', 'Later'),
          '~ every 1 months from 2026/01/05',
          '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
          '    ; :handled: 2026-06-05',
          '    ; Netflix',
          '    Expenses:Netflix  USD 15',
          '    Assets:Checking  USD -15',
          '',
        ].join('\n')
      );
      await push('test-user');
      const [rule] = await service.listRecurring('test-user');
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(true);
      const text = await fs.readFile(file, 'utf-8');
      expect(text).toMatch(
        /Early[\s\S]*\n2026-07-05 Netflix\n[\s\S]*\n\n2026\/07\/10 Later\n[\s\S]*\n~ every 1 months[^]*; :handled: 2026-07-05\n    ; Netflix\n/
      );
      expect(text).not.toContain(':handled: 2026-06-05');
    });

    it('posts an entry saved earlier with two paying lines as it was written', async () => {
      // Written with an amount on each paying line, as the form never
      // writes one: an entry saved earlier is never read back into the
      // form, so it must keep running untouched.
      const postings = [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Checking', amount: '-700', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-200', currency: 'USD' },
      ];
      const postingLines = postings.map(formatPosting);
      const file = path.join(getJournalDir('test-user'), 'main.ledger');
      await fs.writeFile(
        file,
        [
          '~ every 1 months from 2026/01/05',
          '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
          '    ; :handled: 2026-06-05',
          '    ; Rent',
          ...postingLines,
          '',
        ].join('\n')
      );
      await push('test-user');

      const [rule] = await service.listRecurring('test-user');
      expect(rule.postings).toMatchObject(postings);
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(true);

      const text = await fs.readFile(file, 'utf-8');
      expect(text).toContain('2026-07-05 Rent');
      // Each line is there twice: still in the rule, and in the transaction
      // posted from it.
      for (const line of postingLines) expect(text.split(line)).toHaveLength(3);
      const [after] = await service.listRecurring('test-user');
      expect(after.postings).toMatchObject(postings);
    });

    it('rejects a replay: the first post changed the fingerprint', async () => {
      const rule = await seedRule('test-user', '2026-06-05');
      const input = {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      };
      expect(
        (await service.postRecurringOccurrence('test-user', input)).ok
      ).toBe(true);
      const replay = await service.postRecurringOccurrence('test-user', input);
      expect(replay.ok).toBe(false);
      if (!replay.ok) expect(replay.reason).toBe('stale');
    });

    it('rejects posting a non-oldest occurrence', async () => {
      const rule = await seedRule('test-user', '2026-05-05');
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05', // 2026-06-05 is still unhandled
        today: '2026-07-16',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe('invalid');
    });

    it('rule without :handled: has no backlog: only a today-dated occurrence is due', async () => {
      const rule = await seedRule('test-user'); // no handled line
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(false); // oldest unhandled is 2026-08-05 (> today) — nothing due
    });

    it('rejects posting a budget-tagged rule', async () => {
      const block = [
        '~ every 1 months from 2026/01/01',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DBB',
        '    ; :budget:',
        '    Expenses:Food                            USD 400',
        '    Assets:Checking                          USD -400',
        '',
      ].join('\n');
      await fs.writeFile(
        path.join(getJournalDir('test-user'), 'main.ledger'),
        block
      );
      await push('test-user');
      const rules = await service.listRecurring('test-user');
      const result = await service.postRecurringOccurrence('test-user', {
        uid: rules[0].uid!,
        expectedFingerprint: rules[0].fingerprint,
        dueDate: '2026-07-01',
        today: '2026-07-17',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain('Budget');
    });
  });

  describe('skipRecurringOccurrence', () => {
    it('advances :handled: without writing a transaction', async () => {
      const rule = await seedRule('test-user', '2026-06-05');
      const result = await service.skipRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(true);
      const text = await fs.readFile(
        path.join(getJournalDir('test-user'), 'main.ledger'),
        'utf-8'
      );
      expect(text).toContain('; :handled: 2026-07-05');
      expect(text).not.toContain('2026-07-05 Netflix');
    });

    it('rejects skipping a budget-tagged rule', async () => {
      const block = [
        '~ every 1 months from 2026/01/01',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DBB',
        '    ; :budget:',
        '    Expenses:Food                            USD 400',
        '    Assets:Checking                          USD -400',
        '',
      ].join('\n');
      await fs.writeFile(
        path.join(getJournalDir('test-user'), 'main.ledger'),
        block
      );
      await push('test-user');
      const rules = await service.listRecurring('test-user');
      const result = await service.skipRecurringOccurrence('test-user', {
        uid: rules[0].uid!,
        expectedFingerprint: rules[0].fingerprint,
        dueDate: '2026-07-01',
        today: '2026-07-17',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain('Budget');
    });

    it('posting a rule defined in an included file leaves the include untouched', async () => {
      const journalDir = getJournalDir('test-user');
      const includeLine = 'include recurring.ledger';
      await fs.writeFile(
        path.join(journalDir, 'main.ledger'),
        [
          includeLine,
          '',
          '2026/07/01 Opening Balance',
          '    Assets:Checking                             USD 100',
          '    Equity:Opening Balances                    USD -100',
          '',
        ].join('\n')
      );
      await fs.writeFile(
        path.join(journalDir, 'recurring.ledger'),
        [
          '~ every 1 months from 2026/01/05',
          '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJD',
          '    ; :handled: 2026-06-05',
          '    ; Netflix',
          '    Expenses:Netflix                            USD 15',
          '    Assets:Checking                             USD -15',
          '',
        ].join('\n')
      );
      await push('test-user');
      const rules = await service.listRecurring('test-user');
      const rule = rules.find((r) => r.uid === '01HZX5G5KJDS9HQRYK8E5T0DJD')!;

      const result = await service.postRecurringOccurrence('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });
      expect(result.ok).toBe(true);

      const mainText = await fs.readFile(
        path.join(journalDir, 'main.ledger'),
        'utf-8'
      );
      const recurringText = await fs.readFile(
        path.join(journalDir, 'recurring.ledger'),
        'utf-8'
      );
      expect(mainText).toContain('2026-07-05 Netflix');
      expect(mainText.trim().startsWith(includeLine)).toBe(true);
      expect(mainText).not.toContain(':handled:');
      expect(recurringText).toContain('; :handled: 2026-07-05');
      expect(recurringText).not.toContain('; :handled: 2026-06-05');
    });
  });

  it.each([
    ['posting', 'postRecurringOccurrence'],
    ['skipping', 'skipRecurringOccurrence'],
  ] as const)(
    'refuses %s a rule with a line the parser cannot read, and keeps every line',
    async (_action, method) => {
      const unreadableLine = 'Assets:Crypto  1 BTC @ 50000 USD';
      const journal = [
        '~ every 1 months from 2026/01/05',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
        '    ; :handled: 2026-06-05',
        `    ${unreadableLine}`,
        '    Assets:Checking',
        '',
      ].join('\n');
      const file = path.join(getJournalDir('test-user'), 'main.ledger');
      await fs.writeFile(file, journal);
      await push('test-user');
      const [rule] = await service.listRecurring('test-user');

      const result = await service[method]('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });

      expect(await fs.readFile(file, 'utf-8')).toBe(journal);
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringContaining(`"${unreadableLine}"`),
      });
    }
  );

  it.each([
    ['posting', 'postRecurringOccurrence'],
    ['skipping', 'skipRecurringOccurrence'],
  ] as const)(
    '%s leaves a transaction directly under the rule as it was',
    async (_action, method) => {
      const journal = [
        '~ every 1 months from 2026/01/05',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
        '    ; :handled: 2026-06-05',
        '    Expenses:Netflix  USD 15',
        '    Assets:Checking',
        '2026-07-01 * Groceries',
        '    Expenses:Food  USD 20',
        '    Assets:Checking',
        '',
      ].join('\n');
      const file = path.join(getJournalDir('test-user'), 'main.ledger');
      await fs.writeFile(file, journal);
      await push('test-user');
      const [rule] = await service.listRecurring('test-user');

      const result = await service[method]('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });

      expect(result).toEqual({ ok: true });
      const advanced = journal.replace('2026-06-05', '2026-07-05');
      const text = await fs.readFile(file, 'utf-8');
      expect(text.slice(0, advanced.length)).toBe(advanced);
      // What posting adds comes from the rule alone.
      expect(text.slice(advanced.length)).not.toContain('Expenses:Food');
    }
  );

  it.each([
    ['posting', 'postRecurringOccurrence'],
    ['skipping', 'skipRecurringOccurrence'],
  ] as const)(
    '%s changes only the handled date of a rule, whatever its formatting',
    async (_action, method) => {
      const journalDir = getJournalDir('test-user');
      const ruleFile = path.join(journalDir, 'recurring.ledger');
      const ruleText = [
        '; Rules kept by hand',
        '',
        '~ every 1 months from 2026/01/05',
        '  ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
        '  ; Rent',
        '  ; :handled: 2026-06-05',
        '  Expenses:Rent  1,000.50 USD  ; flat 3',
        '  Assets:Checking',
        '',
        '; Nothing below this line',
        '',
      ].join('\n');
      await fs.writeFile(
        path.join(journalDir, 'main.ledger'),
        'include recurring.ledger\n'
      );
      await fs.writeFile(ruleFile, ruleText);
      await push('test-user');
      const [rule] = await service.listRecurring('test-user');

      const result = await service[method]('test-user', {
        uid: rule.uid!,
        expectedFingerprint: rule.fingerprint,
        dueDate: '2026-07-05',
        today: '2026-07-16',
      });

      expect(result).toEqual({ ok: true });
      expect(await fs.readFile(ruleFile, 'utf-8')).toBe(
        ruleText.replace('2026-06-05', '2026-07-05')
      );
    }
  );

  it('adds the handled date under the uid of a rule that has none, and changes nothing else', async () => {
    const uidLine = '  ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC';
    const journal = [
      '~ every 1 months from 2026/01/05',
      uidLine,
      '  ; Rent',
      '  Expenses:Rent  1,000.50 USD',
      '  Assets:Checking',
      '',
    ].join('\n');
    const file = path.join(getJournalDir('test-user'), 'main.ledger');
    await fs.writeFile(file, journal);
    await push('test-user');
    const [rule] = await service.listRecurring('test-user');

    const result = await service.skipRecurringOccurrence('test-user', {
      uid: rule.uid!,
      expectedFingerprint: rule.fingerprint,
      dueDate: '2026-07-05',
      today: '2026-07-05',
    });

    expect(result).toEqual({ ok: true });
    expect(await fs.readFile(file, 'utf-8')).toBe(
      journal.replace(uidLine, `${uidLine}\n  ; :handled: 2026-07-05`)
    );
  });
});
