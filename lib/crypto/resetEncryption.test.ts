// lib/crypto/resetEncryption.test.ts
import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DEK_BYTES } from './constants';
import { resetUserEncryption } from './resetEncryption';
import { hasSessionDek, __resetSessionKeysForTest } from './sessionKeys';
import { UserCryptoRepository } from './userCryptoRepository';
import { DebtShareRepository } from '@/lib/debt-share/repository';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

describe('resetUserEncryption', () => {
  let ctx: TestDbContext;
  let repo: UserCryptoRepository;

  beforeEach(async () => {
    ctx = await setupTestDb('crypto-reset-');
    await ctx.insertUser('alice', 'Alice', 'alice@example.com');
    repo = new UserCryptoRepository(ctx.db);
  });

  afterEach(async () => {
    __resetSessionKeysForTest();
    signOutTestSession();
    await teardownTestDb(ctx);
  });

  it('deletes the userCrypto row, calls both wipes, drops every session DEK, and creates a stub journal', async () => {
    // Arrange: create a userCrypto row
    await repo.create({
      userId: 'alice',
      wrapPassphrase: 'd2FwUGFzcw==',
      passSalt: 'c2FsdA==',
      argonParams: { m: 65536, t: 3, p: 1 },
      wrapRecovery: 'd2FwUg==',
    });
    expect(await repo.exists('alice')).toBe(true);

    // Arrange: unlock two sessions so we can verify both are dropped
    const fakeDek = Buffer.alloc(DEK_BYTES, 0xab);
    unlockTestSession('alice', fakeDek, 'browser-a');
    unlockTestSession('alice', fakeDek, 'browser-b');
    expect(await hasSessionDek('alice')).toBe(true);

    // Arrange: fake injections to keep test hermetic
    const clearRemote = vi.fn().mockResolvedValue(undefined);
    const removeLocalJournal = vi.fn().mockResolvedValue(undefined);

    // Act
    await resetUserEncryption('alice', ctx.db, {
      clearRemote,
      removeLocalJournal,
    });

    // Assert: userCrypto row is gone (returns to 'unset' status)
    expect(await repo.exists('alice')).toBe(false);

    // Assert: both storage wipes were called with the correct userId
    expect(clearRemote).toHaveBeenCalledOnce();
    expect(clearRemote).toHaveBeenCalledWith('alice');
    expect(removeLocalJournal).toHaveBeenCalledOnce();
    expect(removeLocalJournal).toHaveBeenCalledWith('alice');

    // Assert: every session's in-RAM DEK was dropped
    expect(await hasSessionDek('alice')).toBe(false);
    signInTestSession('alice', 'browser-a');
    expect(await hasSessionDek('alice')).toBe(false);

    // Assert: empty stub journal was recreated (ensureLayout ran)
    const journalPath = path.join(
      ctx.tmpDir,
      'journals',
      'alice',
      'main.ledger'
    );
    const stat = await fs.stat(journalPath);
    expect(stat.isFile()).toBe(true);
    const content = await fs.readFile(journalPath, 'utf-8');
    expect(content).toContain('; Ledger journal for user alice');
  });

  it('wipe order: clearRemote before removeLocalJournal before row delete', async () => {
    // Arrange
    await repo.create({
      userId: 'alice',
      wrapPassphrase: 'd2FwUGFzcw==',
      passSalt: 'c2FsdA==',
      argonParams: { m: 65536, t: 3, p: 1 },
      wrapRecovery: 'd2FwUg==',
    });

    const calls: string[] = [];
    const clearRemote = vi.fn().mockImplementation(async () => {
      calls.push('clearRemote');
    });
    const removeLocalJournal = vi.fn().mockImplementation(async () => {
      calls.push('removeLocalJournal');
    });

    // Act
    await resetUserEncryption('alice', ctx.db, {
      clearRemote,
      removeLocalJournal,
    });

    // Assert: order matches brief — remote wipe first, then local, then DB
    expect(calls).toEqual(['clearRemote', 'removeLocalJournal']);
    // Row must be gone (DB delete happened after both wipes)
    expect(await repo.exists('alice')).toBe(false);
  });

  it('user account is NOT deleted — only the userCrypto row is removed', async () => {
    // This is the key distinction from purgeUserData
    await repo.create({
      userId: 'alice',
      wrapPassphrase: 'd2FwUGFzcw==',
      passSalt: 'c2FsdA==',
      argonParams: { m: 65536, t: 3, p: 1 },
      wrapRecovery: 'd2FwUg==',
    });

    await resetUserEncryption('alice', ctx.db, {
      clearRemote: vi.fn().mockResolvedValue(undefined),
      removeLocalJournal: vi.fn().mockResolvedValue(undefined),
    });

    // userCrypto row is gone
    expect(await repo.exists('alice')).toBe(false);

    // But the user row itself still exists
    const { user } = await import('@naeemba/next-starter/schema');
    const { eq } = await import('drizzle-orm');
    const rows = await ctx.db.select().from(user).where(eq(user.id, 'alice'));
    expect(rows).toHaveLength(1);
  });

  it('deletes the user’s debt shares, whose keys came from the old DEK', async () => {
    const shares = new DebtShareRepository(ctx.db);
    await shares.create({
      id: 's1',
      userId: 'alice',
      sealedMeta: 'm',
      sealedPage: 'p',
    });
    await resetUserEncryption('alice', ctx.db, {
      clearRemote: vi.fn().mockResolvedValue(undefined),
      removeLocalJournal: vi.fn().mockResolvedValue(undefined),
    });
    expect(await shares.listByUser('alice')).toEqual([]);
  });
});
