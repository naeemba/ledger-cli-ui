// lib/crypto/sessionKeys.test.ts
import { randomBytes } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_KEY_IDLE_MS,
  __resetSessionKeysForTest,
  dropSessionDek,
  dropUserSessionDeks,
  getSessionDek,
  hasSessionDek,
  setSessionDek,
} from './sessionKeys';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

afterEach(() => {
  __resetSessionKeysForTest();
  signOutTestSession();
  vi.useRealTimers();
});

describe('sessionKeys', () => {
  it('gives the key to the session that unlocked it', async () => {
    const dek = randomBytes(32);
    unlockTestSession('alice', dek);
    expect((await getSessionDek('alice'))!.equals(dek)).toBe(true);
  });

  it('keeps another session of the same user locked', async () => {
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    signInTestSession('alice', 'browser-b');
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('never hands a session the key for another user', async () => {
    unlockTestSession('alice', randomBytes(32));
    expect(await getSessionDek('bob')).toBeUndefined();
  });

  it('is locked with no session at all (a background job)', async () => {
    unlockTestSession('alice', randomBytes(32));
    signOutTestSession();
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('drops one session, leaving the others unlocked', async () => {
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    unlockTestSession('alice', randomBytes(32), 'browser-b');
    dropSessionDek('browser-b');
    expect(await hasSessionDek('alice')).toBe(false);
    signInTestSession('alice', 'browser-a');
    expect(await hasSessionDek('alice')).toBe(true);
  });

  it('drops every session of a user except the ones kept', async () => {
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    unlockTestSession('alice', randomBytes(32), 'browser-b');
    unlockTestSession('bob', randomBytes(32), 'bob-browser');
    dropUserSessionDeks('alice', new Set(['browser-b']));
    signInTestSession('alice', 'browser-a');
    expect(await hasSessionDek('alice')).toBe(false);
    signInTestSession('alice', 'browser-b');
    expect(await hasSessionDek('alice')).toBe(true);
    dropUserSessionDeks('alice');
    expect(await hasSessionDek('alice')).toBe(false);
    signInTestSession('bob', 'bob-browser');
    expect(await hasSessionDek('bob')).toBe(true);
  });

  it('locks a session left idle, and each read restarts the clock', async () => {
    vi.useFakeTimers();
    unlockTestSession('alice', randomBytes(32));
    vi.advanceTimersByTime(SESSION_KEY_IDLE_MS - 1000);
    expect(await hasSessionDek('alice')).toBe(true);
    vi.advanceTimersByTime(SESSION_KEY_IDLE_MS - 1000);
    expect(await hasSessionDek('alice')).toBe(true);
    vi.advanceTimersByTime(SESSION_KEY_IDLE_MS);
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('rejects a wrong-length DEK', () => {
    expect(() =>
      setSessionDek(signInTestSession('alice'), randomBytes(16))
    ).toThrow();
  });

  it('copies the buffer so external mutation cannot corrupt the stored key', async () => {
    const dek = randomBytes(32);
    unlockTestSession('alice', dek);
    dek.fill(0);
    expect((await getSessionDek('alice'))!.equals(Buffer.alloc(32))).toBe(
      false
    );
  });
});
