import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { runLedgerForUser } from './runLedgerForUser';
import { RefusedJournalDirectiveError } from '@/lib/journal/confinement';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

describe('runLedgerForUser', () => {
  let ctx: TestDbContext;
  let repo: JournalRepository;

  beforeEach(async () => {
    ctx = await setupTestDb('runledger-');
    await ctx.insertUser('u1', 'U', 'u1@example.com');
    const dir = getJournalDir('u1');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      '2026/01/01 Lunch\n  Expenses:Food  10 USD\n  Assets:Cash\n',
      'utf-8'
    );
    repo = new JournalRepository(ctx.db);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
  });

  it('runs ledger commodities against the user main file', async () => {
    const stdout = await runLedgerForUser('u1', ['commodities'], repo);
    // ledger may render USD as "$" depending on version/locale
    expect(stdout.trim().length).toBeGreaterThan(0);
  });

  it('omits --price-db when no price-db.ledger exists', async () => {
    const stdout = await runLedgerForUser('u1', ['stats'], repo);
    // stats output contains posting or transaction counts
    expect(stdout).toMatch(/postings|Transactions found/i);
  });

  it('refuses a journal that includes another user before ledger runs', async () => {
    const otherDirectory = getJournalDir('other');
    await fs.mkdir(otherDirectory, { recursive: true });
    await fs.writeFile(path.join(otherDirectory, 'main.ledger'), '', 'utf-8');
    await fs.writeFile(
      path.join(getJournalDir('u1'), 'main.ledger'),
      'include ../other/main.ledger\n',
      'utf-8'
    );
    await expect(runLedgerForUser('u1', ['bal'], repo)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });

  it('refuses an owner price-db.ledger that includes another user, read on every run', async () => {
    const otherDirectory = getJournalDir('other');
    await fs.mkdir(otherDirectory, { recursive: true });
    await fs.writeFile(path.join(otherDirectory, 'main.ledger'), '', 'utf-8');
    const dir = getJournalDir('u1');
    await fs.writeFile(path.join(dir, 'generated-prices.ledger'), '', 'utf-8');
    await fs.writeFile(
      path.join(dir, 'price-db.ledger'),
      'include ../other/main.ledger\n',
      'utf-8'
    );
    await expect(runLedgerForUser('u1', ['bal'], repo)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });
});
