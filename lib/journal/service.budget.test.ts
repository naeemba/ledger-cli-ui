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

describe('JournalService.addBudget / listBudgets', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-budget-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    service = new JournalService(new JournalRepository(ctx.db));
    await fs.mkdir(getJournalDir('test-user'), { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('writes a :budget: tagged directive with no :handled: line', async () => {
    const result = await service.addBudget('test-user', {
      schedule: { unit: 'month', count: 1, anchor: '2026-07-01' },
      note: 'Groceries budget',
      postings: [
        { account: 'Expenses:Food', amount: '400', currency: 'USD' },
        { account: 'Assets:Checking', amount: '', currency: '' },
      ],
    });
    expect(result.ok).toBe(true);
    const text = await fs.readFile(
      path.join(getJournalDir('test-user'), 'main.ledger'),
      'utf-8'
    );
    expect(text).toContain('~ every 1 months from 2026/07/01');
    expect(text).toContain('; :budget:');
    expect(text).not.toContain(':handled:');
  });

  it('rejects a budget line with no Expenses account and writes nothing', async () => {
    const result = await service.addBudget('test-user', {
      schedule: { unit: 'month', count: 1, anchor: '2026-07-01' },
      postings: [
        { account: 'Personal:Care', amount: '50', currency: 'USD' },
        { account: 'Assets:Checking', amount: '', currency: '' },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.postings).toBe(
        'Budget lines must target an Expenses account.'
      );
    }
    const mainLedgerExists = await fs
      .access(path.join(getJournalDir('test-user'), 'main.ledger'))
      .then(() => true)
      .catch(() => false);
    expect(mainLedgerExists).toBe(false);
  });

  it('listBudgets returns only budget rules; listRecurring still returns both', async () => {
    await service.addBudget('test-user', {
      schedule: { unit: 'month', count: 1, anchor: '2026-07-01' },
      postings: [
        { account: 'Expenses:Food', amount: '400', currency: 'USD' },
        { account: 'Assets:Checking', amount: '', currency: '' },
      ],
    });
    await service.addRecurring(
      'test-user',
      {
        schedule: { unit: 'month', count: 1, anchor: '2026-01-05' },
        note: 'Netflix',
        postings: [
          { account: 'Expenses:Subscriptions', amount: '15', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
      '2026-07-17'
    );
    expect(await service.listBudgets('test-user')).toHaveLength(1);
    expect(await service.listRecurring('test-user')).toHaveLength(2);
  });

  it('rejects an invalid draft with fieldErrors', async () => {
    const result = await service.addBudget('test-user', { postings: [] });
    expect(result.ok).toBe(false);
  });

  it('deletes a budget rule when ruleKind is budget', async () => {
    await service.addBudget('test-user', {
      schedule: { unit: 'month', count: 1, anchor: '2026-07-01' },
      postings: [
        { account: 'Expenses:Food', amount: '400', currency: 'USD' },
        { account: 'Assets:Checking', amount: '', currency: '' },
      ],
    });
    const [rule] = await service.listBudgets('test-user');
    const result = await service.deleteRecurring('test-user', {
      kind: 'delete',
      uid: rule!.uid!,
      expectedFingerprint: rule!.fingerprint,
      ruleKind: 'budget',
    });
    expect(result.ok).toBe(true);
    expect(await service.listBudgets('test-user')).toHaveLength(0);
  });

  it('refuses to delete a recurring rule as a budget', async () => {
    await service.addRecurring(
      'test-user',
      {
        schedule: { unit: 'month', count: 1, anchor: '2026-01-05' },
        note: 'Netflix',
        postings: [
          { account: 'Expenses:Subscriptions', amount: '15', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
      '2026-07-17'
    );
    const [rule] = await service.listRecurring('test-user');
    const result = await service.deleteRecurring('test-user', {
      kind: 'delete',
      uid: rule!.uid!,
      expectedFingerprint: rule!.fingerprint,
      ruleKind: 'budget',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe('This entry is not a budget line.');
    }
    expect(await service.listRecurring('test-user')).toHaveLength(1);
  });

  it('refuses to delete a budget rule as recurring', async () => {
    await service.addBudget('test-user', {
      schedule: { unit: 'month', count: 1, anchor: '2026-07-01' },
      postings: [
        { account: 'Expenses:Food', amount: '400', currency: 'USD' },
        { account: 'Assets:Checking', amount: '', currency: '' },
      ],
    });
    const [rule] = await service.listBudgets('test-user');
    const result = await service.deleteRecurring('test-user', {
      kind: 'delete',
      uid: rule!.uid!,
      expectedFingerprint: rule!.fingerprint,
      ruleKind: 'recurring',
    });
    expect(result.ok).toBe(false);
    expect(await service.listBudgets('test-user')).toHaveLength(1);
  });

  it('deletes only the rule, and keeps a transaction written directly under it', async () => {
    const file = path.join(getJournalDir('test-user'), 'main.ledger');
    const before = [
      '2026-06-30 * Rent',
      '    Expenses:Rent  USD 900',
      '    Assets:Checking',
      '',
    ];
    const rule = [
      '~ every 1 months from 2026/01/05',
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
      '    ; Netflix',
      '    Expenses:Netflix  USD 15',
      '    Assets:Checking',
    ];
    const directlyUnder = [
      '2026-07-01 * Groceries',
      '    Expenses:Food  USD 20',
      '    Assets:Checking',
      '',
    ];
    await fs.writeFile(file, [...before, ...rule, ...directlyUnder].join('\n'));
    await push('test-user');
    const [listed] = await service.listRecurring('test-user');

    const result = await service.deleteRecurring('test-user', {
      kind: 'delete',
      uid: listed.uid!,
      expectedFingerprint: listed.fingerprint,
      ruleKind: 'recurring',
    });

    expect(result).toEqual({ ok: true });
    expect(await fs.readFile(file, 'utf-8')).toBe(
      [...before, ...directlyUnder].join('\n')
    );
  });

  it('still lists a budget line saved earlier with two paying lines, as written', async () => {
    // Written with an amount on each paying line, as the form never writes
    // one. A line saved earlier is never read back into the form.
    const file = path.join(getJournalDir('test-user'), 'main.ledger');
    const block = [
      '~ every 1 months from 2026/01/01',
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
      '    ; :budget:',
      '    Expenses:Groceries                          USD 500',
      '    Assets:Checking                             USD -300',
      '    Assets:Cash                                 USD -200',
      '',
    ].join('\n');
    await fs.writeFile(file, block);
    await push('test-user');

    const [line] = await service.listBudgets('test-user');
    expect(line.postings).toMatchObject([
      { account: 'Expenses:Groceries', amount: '500', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-300', currency: 'USD' },
      { account: 'Assets:Cash', amount: '-200', currency: 'USD' },
    ]);
    expect(await fs.readFile(file, 'utf-8')).toBe(block);
  });
});
