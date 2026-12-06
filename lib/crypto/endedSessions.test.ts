import { randomBytes } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropEndedSessionKeys } from './endedSessions';
import { __resetSessionKeysForTest, hasSessionDek } from './sessionKeys';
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
import { session } from '@naeemba/next-starter/schema';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

describe('dropEndedSessionKeys', () => {
  let ctx: TestDbContext;

  beforeEach(async () => {
    ctx = await setupTestDb('ended-sessions-');
    await ctx.insertUser('alice');
  });

  afterEach(async () => {
    __resetSessionKeysForTest();
    signOutTestSession();
    await teardownTestDb(ctx);
  });

  it('signing out of one browser drops its key and keeps the other', async () => {
    // Only browser-b's session row is left: browser-a signed out.
    await ctx.db.insert(session).values({
      id: 'browser-b',
      token: 'token-b',
      userId: 'alice',
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    unlockTestSession('alice', randomBytes(32), 'browser-b');

    await dropEndedSessionKeys('alice', ctx.db);

    expect(await hasSessionDek('alice')).toBe(true); // browser-b
    signInTestSession('alice', 'browser-a');
    expect(await hasSessionDek('alice')).toBe(false);
  });
});
