import { randomBytes } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cryptoStatus } from './gate';
import { __resetSessionKeysForTest } from '@/lib/crypto/sessionKeys';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';

const existsMock = vi.fn();
vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
vi.mock('@/lib/crypto', () => ({
  getUserCryptoRepository: () => ({ exists: existsMock }),
}));

afterEach(() => {
  __resetSessionKeysForTest();
  signOutTestSession();
  vi.clearAllMocks();
});

describe('cryptoStatus', () => {
  it('unset when no row', async () => {
    existsMock.mockResolvedValue(false);
    expect(await cryptoStatus('a')).toBe('unset');
  });
  it('locked when row but no DEK', async () => {
    existsMock.mockResolvedValue(true);
    expect(await cryptoStatus('a')).toBe('locked');
  });
  it('ready when row and DEK', async () => {
    existsMock.mockResolvedValue(true);
    unlockTestSession('a', randomBytes(32));
    expect(await cryptoStatus('a')).toBe('ready');
  });
  it('ready without a database read when the key is held', async () => {
    unlockTestSession('a', randomBytes(32));
    expect(await cryptoStatus('a')).toBe('ready');
    expect(existsMock).not.toHaveBeenCalled();
  });
  it('locked in another session of a user who unlocked elsewhere', async () => {
    existsMock.mockResolvedValue(true);
    unlockTestSession('a', randomBytes(32), 'browser-a');
    signInTestSession('a', 'browser-b');
    expect(await cryptoStatus('a')).toBe('locked');
  });
});
