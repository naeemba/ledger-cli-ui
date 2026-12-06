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
import * as authServer from '@/lib/auth-server';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';
import { redirect } from 'next/navigation';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

afterEach(() => {
  __resetSessionKeysForTest();
  signOutTestSession();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const storedSessionIds = (): string[] => [
  ...(
    globalThis as { __ledgerSessionDeks?: Map<string, unknown> }
  ).__ledgerSessionDeks!.keys(),
];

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

  it("frees an idle session's key when another session unlocks", () => {
    vi.useFakeTimers();
    unlockTestSession('alice', randomBytes(32), 'browser-a');
    vi.advanceTimersByTime(SESSION_KEY_IDLE_MS);
    unlockTestSession('bob', randomBytes(32), 'bob-browser');
    expect(storedSessionIds()).toEqual(['bob-browser']);
  });

  it('reads a failed session lookup as locked', async () => {
    unlockTestSession('alice', randomBytes(32));
    vi.spyOn(authServer, 'getSession').mockRejectedValueOnce(
      new Error('database down')
    );
    expect(await getSessionDek('alice')).toBeUndefined();
  });

  it("rethrows Next's control-flow errors instead of reading them as locked", async () => {
    unlockTestSession('alice', randomBytes(32));
    let controlFlow: unknown;
    try {
      redirect('/sign-in');
    } catch (error) {
      controlFlow = error;
    }
    vi.spyOn(authServer, 'getSession').mockRejectedValueOnce(controlFlow);
    await expect(getSessionDek('alice')).rejects.toBe(controlFlow);
  });

  it('rejects a wrong-length DEK', () => {
    expect(() =>
      setSessionDek('alice-session', 'alice', randomBytes(16))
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
