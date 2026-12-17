// lib/journal/service.enableEncryption.test.ts
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isCiphertext } from '@/lib/crypto/fileCrypto';
import {
  LockedError,
  __resetSessionKeysForTest,
} from '@/lib/crypto/sessionKeys';
import { journalService } from '@/lib/journal';
import { getJournalDir } from '@/lib/journal/layout';
import { resetObjectStore, getObjectStore, push, pull } from '@/lib/storage';
import { keyFor } from '@/lib/storage/manifest';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import {
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

// resetObjectStore() + STORAGE_BACKEND=memory (default when not 's3') forces a
// fresh MemoryObjectStore for each test — mirrors quota-enforcement.test.ts.

describe('JournalService.enableEncryption', () => {
  let ctx: TestDbContext;
  beforeEach(async () => {
    ctx = await setupTestDb('enable-enc-');
    await ctx.insertUser('alice');
    resetObjectStore();
  });
  afterEach(async () => {
    __resetSessionKeysForTest();
    signOutTestSession();
    await teardownTestDb(ctx);
  });

  it('re-encrypts existing plaintext files and is idempotent', async () => {
    const userId = 'alice';
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      '2026/01/01 Opening\n  Assets:Cash  $10\n'
    );

    // Push the plaintext file to remote first (simulates pre-encryption state:
    // user already has unencrypted files on the remote store).
    await push(userId);

    unlockTestSession(userId, randomBytes(32));
    await journalService.enableEncryption(userId);

    const remote = await getObjectStore().get(keyFor(userId, 'main.ledger'));
    expect(isCiphertext(remote.body)).toBe(true);

    // Round-trip: wipe local, pull, assert original plaintext is recoverable (catches double-encryption)
    await fs.unlink(path.join(dir, 'main.ledger'));
    await pull(userId);
    const recovered = await fs.readFile(path.join(dir, 'main.ledger'), 'utf8');
    expect(recovered).toBe('2026/01/01 Opening\n  Assets:Cash  $10\n');

    // idempotent: re-running uploads the same content, still encrypted
    await journalService.enableEncryption(userId);
    const reuploaded = await getObjectStore().get(
      keyFor(userId, 'main.ledger')
    );
    expect(isCiphertext(reuploaded.body)).toBe(true);
    await fs.unlink(path.join(dir, 'main.ledger'));
    await pull(userId);
    expect(await fs.readFile(path.join(dir, 'main.ledger'), 'utf8')).toBe(
      '2026/01/01 Opening\n  Assets:Cash  $10\n'
    );
  });

  // The local copy is what ledger reads. A pull after setup does not download
  // again (the stored ETags match the manifest), so ciphertext left on disk
  // here crashed every page with "The app couldn't start".
  it('leaves the local copy in plaintext for ledger to read', async () => {
    const userId = 'alice';
    const dir = getJournalDir(userId);
    const files = {
      'main.ledger': '2026/01/01 Opening\n  Assets:Cash  $10\n',
      'generated-prices.ledger': 'P 2026/01/01 BTC $50000\n',
    };
    await fs.mkdir(dir, { recursive: true });
    for (const [name, body] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), body);
    }
    await push(userId);

    unlockTestSession(userId, randomBytes(32));
    await journalService.enableEncryption(userId);
    await pull(userId);

    for (const [name, body] of Object.entries(files)) {
      expect(await fs.readFile(path.join(dir, name), 'utf8')).toBe(body);
      const remote = await getObjectStore().get(keyFor(userId, name));
      expect(isCiphertext(remote.body)).toBe(true);
    }
  });

  it('throws LockedError when no session DEK', async () => {
    const dir = getJournalDir('alice');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'main.ledger'), 'x');
    await expect(
      journalService.enableEncryption('alice')
    ).rejects.toBeInstanceOf(LockedError);
  });
});
