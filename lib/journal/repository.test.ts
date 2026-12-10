import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GENERATED_PRICE_DB_NAME, getJournalDir } from './layout';
import { JournalRepository } from './repository';
import { getObjectStore, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

// The rebuild reads the app-wide database, which the test database does not share.
const rebuildPriceDbOnFirstRead = vi.hoisted(() =>
  vi.fn(async (_userId: string) => {})
);
vi.mock('@/lib/prices/firstRead', () => ({ rebuildPriceDbOnFirstRead }));

describe('JournalRepository.getFingerprint', () => {
  let ctx: TestDbContext;
  let repo: JournalRepository;

  beforeEach(async () => {
    ctx = await setupTestDb('repo-fp-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    repo = new JournalRepository(ctx.db);
    resetObjectStore();
    await fs.rm(getJournalDir('test-user'), { recursive: true, force: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(getJournalDir('test-user'), { recursive: true, force: true });
  });

  it('returns a 64-char hex fingerprint for a brand-new user', async () => {
    const fp = await repo.getFingerprint('test-user');
    expect(fp).toMatch(/^[a-f0-9]{64}$/);
  });

  it('changes the fingerprint after a file is added and pushed', async () => {
    const { pull, push } = await import('@/lib/storage');
    const before = await repo.getFingerprint('test-user');
    await pull('test-user');
    await fs.writeFile(
      path.join(getJournalDir('test-user'), 'main.ledger'),
      '2024-01-01 x\n    A  1\n    B\n'
    );
    await push('test-user');
    const after = await repo.getFingerprint('test-user');
    expect(after).not.toBe(before);
  });

  it('rebuilds the price file before the pull, so the fingerprint covers it', async () => {
    const before = await repo.getFingerprint('test-user');
    // Stands in for the rebuild uploading a rewritten price file.
    rebuildPriceDbOnFirstRead.mockImplementationOnce(async (userId) => {
      await getObjectStore().put(
        `journals/${userId}/${GENERATED_PRICE_DB_NAME}`,
        Buffer.from('P 2026/12/10 USDT 1.52 AU$\n')
      );
    });
    const after = await repo.getFingerprint('test-user');
    expect(rebuildPriceDbOnFirstRead).toHaveBeenCalledWith('test-user');
    expect(after).not.toBe(before);
  });
});

describe('JournalRepository.ensureLayoutCached', () => {
  let ctx: TestDbContext;
  let repo: JournalRepository;

  beforeEach(async () => {
    ctx = await setupTestDb('repo-layout-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    repo = new JournalRepository(ctx.db);
    resetObjectStore();
    await fs.rm(getJournalDir('test-user'), { recursive: true, force: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(getJournalDir('test-user'), { recursive: true, force: true });
  });

  it("pulls first, so a cold local cache still finds the owner's price-db.ledger", async () => {
    await getObjectStore().put(
      'journals/test-user/price-db.ledger',
      Buffer.from('commodity KIRT\n    alias Kirt\n')
    );
    const { userPriceDbPath } = await repo.ensureLayoutCached('test-user');
    expect(userPriceDbPath).toBe(
      path.join(getJournalDir('test-user'), 'price-db.ledger')
    );
  });
});

describe('JournalRepository.setMainFile', () => {
  let ctx: TestDbContext;
  let repo: JournalRepository;

  beforeEach(async () => {
    ctx = await setupTestDb('repo-setmain-');
    await ctx.insertUser('test-user', 'Test', 'test@example.com');
    repo = new JournalRepository(ctx.db);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
  });

  it('creates the userSetting row when none exists (upsert insert path)', async () => {
    // Fresh user: no userSetting row yet — plain UPDATE would silently no-op,
    // leaving mainFile as the default 'main.ledger'. Upsert must CREATE the row.
    await repo.setMainFile('test-user', 'custom.ledger');
    const layout = await repo.getLayout('test-user');
    expect(layout.mainFile).toBe('custom.ledger');
  });

  it('updates the userSetting row when one already exists (upsert update path)', async () => {
    await repo.setMainFile('test-user', 'custom.ledger');
    await repo.setMainFile('test-user', 'other.ledger');
    const layout = await repo.getLayout('test-user');
    expect(layout.mainFile).toBe('other.ledger');
  });
});
