import { randomBytes } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import {
  __resetSessionKeysForTest,
  hasSessionDek,
} from '@/lib/crypto/sessionKeys';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
vi.mock('@/lib/audit', () => ({
  auditService: { record: vi.fn() },
  auditRequestMeta: vi.fn(async () => ({})),
}));

afterEach(() => {
  __resetSessionKeysForTest();
  signOutTestSession();
});

describe('POST /api/crypto/lock', () => {
  it('locks this session and leaves the user’s other sessions unlocked', async () => {
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    unlockTestSession('alice', randomBytes(32), 'browser-b');

    const res = await POST();

    expect(res.status).toBe(204);
    expect(await hasSessionDek('alice')).toBe(false);
    signInTestSession('alice', 'browser-a');
    expect(await hasSessionDek('alice')).toBe(true);
  });
});
