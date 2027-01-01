import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { fingerprintDraft } from './fingerprint';
import { getJournalDir } from './layout';
import { parseJournalFile } from './parser';
import { JournalRepository } from './repository';
import { JournalService } from './service';
import { findUidInBlock } from '@/lib/journal/uid';
import { getObjectStore, resetObjectStore, push } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

const insertTestUser = async (ctx: TestDbContext) => {
  await ctx.insertUser('test-user', 'Test', 'test@example.com');
};

describe('JournalService.addTransaction', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-add-');
    await insertTestUser(ctx);
    service = new JournalService(new JournalRepository(ctx.db));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('stamps a ULID on the new block', async () => {
    const userId = 'test-user';
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    const result = await service.addTransaction(userId, {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
      ],
    });
    expect(result.ok).toBe(true);
    const text = await fs.readFile(
      path.join(getJournalDir(userId), 'main.ledger'),
      'utf-8'
    );
    expect(findUidInBlock(text)).not.toBeNull();
  });

  it('returns fieldErrors on invalid input', async () => {
    const result = await service.addTransaction('test-user', {
      date: 'not-a-date',
      payee: 'lunch',
      status: 'none',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.date).toBeDefined();
  });

  it('refuses a new expense with a commodity-less amount', async () => {
    const userId = 'test-user';
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    const result = await service.addTransaction(userId, {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: '' },
        { account: 'Assets:Cash', amount: '-10', currency: '' },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors['postings.0.currency']).toBe(
        'Currency is required'
      );
    }
  });

  it('persists an added transaction to canonical storage', async () => {
    const userId = 'test-user';
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    const res = await service.addTransaction(userId, {
      date: '2024-03-01',
      payee: 'Coffee',
      postings: [
        { account: 'Expenses:Food', amount: '3', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-3', currency: 'USD' },
      ],
    });
    expect(res.ok).toBe(true);
    const store = getObjectStore();
    const remote = await store.list(`journals/${userId}/`);
    expect(remote.length).toBeGreaterThan(0);
  });
});

describe('JournalService.addTransactions', () => {
  let ctx: TestDbContext;
  let service: JournalService;
  const userId = 'test-user';
  const mainLedger = () => path.join(getJournalDir(userId), 'main.ledger');
  const coffee = {
    date: '2024-03-01',
    payee: 'Coffee',
    postings: [
      { account: 'Expenses:Food', amount: '3', currency: 'USD' },
      { account: 'Assets:Cash', amount: '-3', currency: 'USD' },
    ],
  };

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-add-many-');
    await insertTestUser(ctx);
    service = new JournalService(new JournalRepository(ctx.db));
    await fs.mkdir(getJournalDir(userId), { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('appends every draft with its own uid', async () => {
    const result = await service.addTransactions(userId, [
      coffee,
      { ...coffee, payee: 'Tea' },
    ]);
    expect(result.ok && new Set(result.uids).size).toBe(2);
    const text = await fs.readFile(mainLedger(), 'utf-8');
    expect(text).toContain('Coffee');
    expect(text).toContain('Tea');
  });

  it('writes none of them when ledger rejects one', async () => {
    const result = await service.addTransactions(userId, [
      coffee,
      {
        ...coffee,
        payee: 'Tea',
        // Unbalanced: ledger refuses it.
        postings: [coffee.postings[0], { ...coffee.postings[1], amount: '-2' }],
      },
    ]);
    expect(result).toMatchObject({ ok: false, reason: 'parse-failed' });
    expect(await fs.readFile(mainLedger(), 'utf-8')).not.toContain('Coffee');
  });
});

describe('JournalService.editTransaction', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-edit-');
    await insertTestUser(ctx);
    service = new JournalService(new JournalRepository(ctx.db));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('rewrites only the target block; rest byte-exact', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    const before =
      '; header comment\n\n' +
      '2024-09-01 lunch\n' +
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC\n' +
      '    Expenses:Food                            USD 10\n' +
      '    Assets:Cash                              USD -10\n' +
      '\n' +
      '2024-09-02 coffee\n' +
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DKZ\n' +
      '    Expenses:Coffee                          USD 4\n' +
      '    Assets:Cash                              USD -4\n';
    await fs.writeFile(path.join(dir, 'main.ledger'), before);
    await push(userId);

    const draftBefore = {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none' as const,
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
      ],
    };
    const fp = fingerprintDraft(draftBefore);

    const result = await service.editTransaction(userId, {
      kind: 'edit',
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      expectedFingerprint: fp,
      draft: {
        ...draftBefore,
        postings: [
          { account: 'Expenses:Food', amount: '12', currency: 'USD' },
          { account: 'Assets:Cash', amount: '-12', currency: 'USD' },
        ],
      },
    });
    expect(result.ok).toBe(true);

    const after = await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8');
    expect(after).toContain('USD 12');
    expect(after).toContain('USD -12');
    expect(after).toContain('2024-09-02 coffee');
    expect(after).toContain('USD 4');
    expect(after.startsWith('; header comment\n\n')).toBe(true);
  });

  describe('a commodity-less amount', () => {
    const UID = '01HZX5G5KJDS9HQRYK8E5T0DJC';
    const LUNCH =
      '2024-09-01 lunch\n' +
      `    ; :uid: ${UID}\n` +
      '    Expenses:Food    10\n' +
      '    Assets:Cash\n';

    // Writes LUNCH and submits it back as the edit page loads it, with the
    // Expenses:Food amount set to `amount`, plus any `extraPostings` modelled
    // on that posting.
    const editLunchAmount = async (
      amount: string,
      extraPostings: { account: string; amount: string }[] = []
    ) => {
      const userId = 'test-user';
      const dir = getJournalDir(userId);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'main.ledger'), LUNCH);
      await push(userId);
      const [lunch] = parseJournalFile('main.ledger', LUNCH);
      const draft = lunch.withDefaultCurrency('USD').toWire('edit');
      draft.postings[0] = { ...draft.postings[0], amount };
      for (const extra of extraPostings) {
        draft.postings.push({ ...draft.postings[0], ...extra });
      }
      const result = await service.editTransaction(userId, {
        kind: 'edit',
        uid: UID,
        expectedFingerprint: lunch.fingerprint!,
        draft: { ...draft, uid: UID },
      });
      return { result, dir };
    };

    it('saves it back bare when left unchanged', async () => {
      const { result, dir } = await editLunchAmount('10');
      expect(result.ok).toBe(true);
      expect(await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8')).toMatch(
        /Expenses:Food\s+10$/m
      );
    });

    it('refuses a changed one, naming the posting', async () => {
      const { result } = await editLunchAmount('12');
      expect(result).toMatchObject({
        ok: false,
        reason: 'invalid',
        message: 'The amount on Expenses:Food needs a commodity.',
        fieldErrors: { 'postings.0.currency': 'Currency is required' },
      });
    });

    it('names each bare posting once, by position when its account is blank', async () => {
      const { result } = await editLunchAmount('12', [
        { account: 'Expenses:Food', amount: '13' },
        { account: '', amount: '5' },
      ]);
      expect(result).toMatchObject({
        ok: false,
        message: 'The amounts on Expenses:Food, posting 4 need a commodity.',
      });
    });
  });

  it('returns stale when fingerprint does not match', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      '2024-09-01 lunch\n    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC\n    Expenses:Food  USD 10\n    Assets:Cash\n'
    );
    await push(userId);

    const result = await service.editTransaction(userId, {
      kind: 'edit',
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      expectedFingerprint: 'deadbeef'.repeat(8),
      draft: {
        date: '2024-09-01',
        payee: 'lunch',
        status: 'none',
        uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
        postings: [
          { account: 'Expenses:Food', amount: '12', currency: 'USD' },
          { account: 'Assets:Cash', amount: '-12', currency: 'USD' },
        ],
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('stale');
  });

  it('returns not-found for unknown uid', async () => {
    const userId = 'test-user';
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    await fs.writeFile(
      path.join(getJournalDir(userId), 'main.ledger'),
      '2024-09-01 lunch\n    Expenses:Food  USD 10\n    Assets:Cash\n'
    );
    await push(userId);

    const result = await service.editTransaction(userId, {
      kind: 'edit',
      uid: '01HZX5G5KJDS9HQRYK8E5T0XXX',
      expectedFingerprint: 'deadbeef'.repeat(8),
      draft: {
        date: '2024-09-01',
        payee: 'lunch',
        status: 'none',
        uid: '01HZX5G5KJDS9HQRYK8E5T0XXX',
        postings: [
          { account: 'Expenses:Food', amount: '10', currency: 'USD' },
          { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
        ],
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('not-found');
  });
});

describe('JournalService.deleteTransaction', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-del-');
    await insertTestUser(ctx);
    service = new JournalService(new JournalRepository(ctx.db));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('removes the block plus the trailing blank line', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    const before =
      '2024-09-01 lunch\n' +
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC\n' +
      '    Expenses:Food  USD 10\n' +
      '    Assets:Cash\n' +
      '\n' +
      '2024-09-02 coffee\n' +
      '    Expenses:Coffee  USD 4\n' +
      '    Assets:Cash\n';
    await fs.writeFile(path.join(dir, 'main.ledger'), before);
    await push(userId);

    const draft = {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none' as const,
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ],
    };
    const fp = fingerprintDraft(draft);

    const result = await service.deleteTransaction(userId, {
      kind: 'delete',
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      expectedFingerprint: fp,
    });
    expect(result.ok).toBe(true);

    const after = await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8');
    expect(after).toBe(
      '2024-09-02 coffee\n    Expenses:Coffee  USD 4\n    Assets:Cash\n'
    );
  });

  it('removes the leading blank line when block is last in file', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    const before =
      '2024-09-02 coffee\n' +
      '    Expenses:Coffee  USD 4\n' +
      '    Assets:Cash\n' +
      '\n' +
      '2024-09-01 lunch\n' +
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC\n' +
      '    Expenses:Food  USD 10\n' +
      '    Assets:Cash\n';
    await fs.writeFile(path.join(dir, 'main.ledger'), before);
    await push(userId);

    const draft = {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none' as const,
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ],
    };
    const fp = fingerprintDraft(draft);

    const result = await service.deleteTransaction(userId, {
      kind: 'delete',
      uid: '01HZX5G5KJDS9HQRYK8E5T0DJC',
      expectedFingerprint: fp,
    });
    expect(result.ok).toBe(true);

    const after = await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8');
    expect(after).toBe(
      '2024-09-02 coffee\n    Expenses:Coffee  USD 4\n    Assets:Cash\n'
    );
  });

  it('keeps a transaction written directly under it, and the blank line above', async () => {
    const userId = 'test-user';
    const file = path.join(getJournalDir(userId), 'main.ledger');
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    const uid = '01HZX5G5KJDS9HQRYK8E5T0DJC';
    const above =
      '2024-08-31 rent\n    Expenses:Rent  USD 900\n    Assets:Cash\n\n';
    const lunch = `2024-09-01 lunch\n    ; :uid: ${uid}\n    Expenses:Food  USD 10\n    Assets:Cash\n`;
    const directlyUnder =
      '2024-09-02 coffee\n    Expenses:Coffee  USD 4\n    Assets:Cash\n';
    await fs.writeFile(file, above + lunch + directlyUnder);
    await push(userId);
    const found = await service.findTransaction(userId, uid);

    const result = await service.deleteTransaction(userId, {
      kind: 'delete',
      uid,
      expectedFingerprint: found!.fingerprint!,
    });

    expect(result).toEqual({ ok: true });
    expect(await fs.readFile(file, 'utf-8')).toBe(above + directlyUnder);
  });

  // Guards the undo path (undoTransactionAction): the fingerprint resolved via
  // findTransaction(uid) must live in the same space the delete stale-guard
  // compares against, so undo actually removes the row. A getFingerprint-style
  // regression (whole-journal fingerprint) would make this delete return stale.
  it('deletes a just-added row using the fingerprint from findTransaction', async () => {
    const userId = 'test-user';
    await fs.mkdir(getJournalDir(userId), { recursive: true });

    const added = await service.addTransaction(userId, {
      date: '2024-09-01',
      payee: 'lunch',
      status: 'none',
      postings: [
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
      ],
    });
    expect(added.ok).toBe(true);
    const uid = added.ok ? added.uid : '';

    const found = await service.findTransaction(userId, uid);
    expect(found?.fingerprint).toBeTruthy();

    const result = await service.deleteTransaction(userId, {
      kind: 'delete',
      uid,
      expectedFingerprint: found!.fingerprint!,
    });
    expect(result.ok).toBe(true);

    expect(await service.findTransaction(userId, uid)).toBeNull();
  });
});

describe('JournalService.backfillUids', () => {
  let ctx: TestDbContext;
  let service: JournalService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('journal-bf-');
    await insertTestUser(ctx);
    service = new JournalService(new JournalRepository(ctx.db));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('inserts UID into every block lacking one', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      [
        '2024-09-01 lunch',
        '    Expenses:Food  USD 10',
        '    Assets:Cash',
        '',
        '2024-09-02 coffee',
        '    Expenses:Coffee  USD 4',
        '    Assets:Cash',
        '',
      ].join('\n')
    );

    const result = await service.backfillUids(userId);
    expect(result.uidsAdded).toBe(2);
    expect(result.filesTouched).toBe(1);
  });

  it('gives two transactions with no blank line between them a uid each', async () => {
    const userId = 'test-user';
    const file = path.join(getJournalDir(userId), 'main.ledger');
    await fs.mkdir(getJournalDir(userId), { recursive: true });
    const postings = '    Expenses:Food  USD 10\n    Assets:Cash\n';
    await fs.writeFile(
      file,
      `2024-09-01 lunch\n${postings}2024-09-02 coffee\n${postings}`
    );

    const result = await service.backfillUids(userId);

    const uidLine = '    ; :uid: [0-9A-Z]{26}\n';
    expect(await fs.readFile(file, 'utf-8')).toMatch(
      new RegExp(
        `^2024-09-01 lunch\n${uidLine}${postings}2024-09-02 coffee\n${uidLine}${postings}$`
      )
    );
    expect(result.uidsAdded).toBe(2);
  });

  it('is idempotent — a second pass adds nothing', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      [
        '2024-09-01 lunch',
        '    Expenses:Food  USD 10',
        '    Assets:Cash',
        '',
      ].join('\n')
    );

    const first = await service.backfillUids(userId);
    expect(first.uidsAdded).toBe(1);

    const second = await service.backfillUids(userId);
    expect(second.uidsAdded).toBe(0);
    expect(second.filesTouched).toBe(0);
  });

  it('preserves byte-for-byte content outside the UID insertion', async () => {
    const userId = 'test-user';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    const original =
      '2024/09/01 lunch\n\tExpenses:Food\t10 USD\n\tAssets:Cash\n';
    await fs.writeFile(path.join(dir, 'main.ledger'), original);

    await service.backfillUids(userId);
    const text = await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8');
    const uid = findUidInBlock(text);
    expect(uid).not.toBeNull();
    const lines = text.split('\n');
    expect(lines[0]).toBe('2024/09/01 lunch');
    expect(lines[2]).toBe('\tExpenses:Food\t10 USD');
    expect(lines[3]).toBe('\tAssets:Cash');
    expect(lines[1]).toBe(`\t; :uid: ${uid}`);
  });
});
