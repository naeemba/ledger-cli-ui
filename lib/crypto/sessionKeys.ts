// lib/crypto/sessionKeys.ts
import { DEK_BYTES } from './constants';
import { unstable_rethrow } from 'next/navigation';

/**
 * How long an unlocked session keeps its key with no request touching it.
 * Every read of the key (a page load, a save) restarts the clock, so working
 * in the app never locks it; a tab left open overnight does. The session's own
 * expiry is the hard cap on top of this.
 */
export const SESSION_KEY_IDLE_MS = 2 * 60 * 60 * 1000;

type SessionKey = {
  userId: string;
  dek: Buffer;
  expiresAt: number;
  lastUsedAt: number;
};

/** The auth session a key belongs to: unlocking one browser unlocks only it. */
export type KeySession = { id: string; userId: string; expiresAt: Date };

// The in-RAM DEK store MUST live on `globalThis`, not in a plain module-level
// `const`. Next.js evaluates this module in separate instances per server
// context (route handlers, RSC render, instrumentation), so a module-scoped Map
// would let the unlock API route (setSessionDek) and the CryptoGate render
// (hasSessionDek) write to and read from *different* maps — the gate would never
// see the unlocked DEK and would bounce every unlocked user back to
// /crypto/unlock. Pinning the Map on globalThis gives every instance one shared
// store for the lifetime of the process. Keyed by auth session id, not user id.
const globalForSessionKeys = globalThis as typeof globalThis & {
  __ledgerSessionDeks?: Map<string, SessionKey>;
};
const keys = (globalForSessionKeys.__ledgerSessionDeks ??= new Map<
  string,
  SessionKey
>());

/** Thrown when an operation needs the DEK but the session is locked. */
export class LockedError extends Error {
  constructor(message = 'Journal is locked; unlock to continue.') {
    super(message);
    this.name = 'LockedError';
  }
}

const isStale = (key: SessionKey, now: number): boolean =>
  now >= key.expiresAt || now - key.lastUsedAt >= SESSION_KEY_IDLE_MS;

// A revoked session's key is already unreachable (the lookup needs better-auth
// to return that session), so this only frees the memory.
const dropStale = (now: number): void => {
  for (const [sessionId, key] of keys) {
    if (isStale(key, now)) keys.delete(sessionId);
  }
};

export const setSessionDek = (session: KeySession, dek: Buffer): void => {
  if (dek.length !== DEK_BYTES) {
    throw new Error(`DEK must be ${DEK_BYTES} bytes, got ${dek.length}`);
  }
  const now = Date.now();
  dropStale(now);
  keys.set(session.id, {
    userId: session.userId,
    dek: Buffer.from(dek), // defensive copy
    expiresAt: session.expiresAt.getTime(),
    lastUsedAt: now,
  });
};

/**
 * The key of this request's auth session, if that session unlocked it and
 * belongs to `userId`. Outside a request (the price cron, a script) there is no
 * session, so the answer is undefined: locked. Next's own control-flow errors
 * (a dynamic-rendering bailout) are rethrown, never read as locked.
 */
export const getSessionDek = async (
  userId: string
): Promise<Buffer | undefined> => {
  let current;
  try {
    const { getSession } = await import('@/lib/auth-server');
    current = await getSession();
  } catch (error) {
    unstable_rethrow(error);
    return undefined;
  }
  if (!current || current.user.id !== userId) return undefined;
  const key = keys.get(current.session.id);
  if (!key || key.userId !== userId) return undefined;
  const now = Date.now();
  if (isStale(key, now)) {
    keys.delete(current.session.id);
    return undefined;
  }
  key.lastUsedAt = now;
  key.expiresAt = new Date(current.session.expiresAt).getTime(); // the session slides
  return key.dek;
};

export const hasSessionDek = async (userId: string): Promise<boolean> =>
  (await getSessionDek(userId)) !== undefined;

/** Lock one session (Lock, sign-out). */
export const dropSessionDek = (sessionId: string): void => {
  keys.delete(sessionId);
};

/**
 * Lock every session of a user except those in `keep`: all of them on reset
 * encryption and account deletion, the ended ones after a sign-out or revoke.
 */
export const dropUserSessionDeks = (
  userId: string,
  keep: ReadonlySet<string> = new Set()
): void => {
  for (const [sessionId, key] of keys) {
    if (key.userId === userId && !keep.has(sessionId)) keys.delete(sessionId);
  }
};

/** Test-only: clear all in-RAM keys between tests. */
export const __resetSessionKeysForTest = (): void => {
  keys.clear();
};
