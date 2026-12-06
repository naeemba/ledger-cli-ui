import { setSessionDek } from '@/lib/crypto/sessionKeys';

/**
 * The auth session a test's "request" runs in. A test file routes
 * `@/lib/auth-server` here with
 *
 *   vi.mock('@/lib/auth-server', async () =>
 *     (await import('@/lib/test-utils/session')).authServerMock()
 *   );
 *
 * and then signs in, unlocks or switches sessions with the helpers below.
 * Reset it in afterEach with `signOutTestSession()`.
 */
type TestSession = { id: string; userId: string; expiresAt: Date };

const state: { current: TestSession | null } = { current: null };

const DAY_MS = 24 * 60 * 60 * 1000;

export const signInTestSession = (
  userId: string,
  sessionId = `${userId}-session`
): TestSession => {
  state.current = {
    id: sessionId,
    userId,
    expiresAt: new Date(Date.now() + 7 * DAY_MS),
  };
  return state.current;
};

/** Sign in as this session and unlock it with `dek`. */
export const unlockTestSession = (
  userId: string,
  dek: Buffer,
  sessionId = `${userId}-session`
): TestSession => {
  const session = signInTestSession(userId, sessionId);
  setSessionDek(session, dek);
  return session;
};

export const signOutTestSession = (): void => {
  state.current = null;
};

const currentAuthSession = () =>
  state.current && {
    session: {
      id: state.current.id,
      userId: state.current.userId,
      expiresAt: state.current.expiresAt,
    },
    user: { id: state.current.userId },
  };

export const authServerMock = () => ({
  getSession: async () => currentAuthSession(),
  requireSession: async () => {
    const session = currentAuthSession();
    if (!session) throw new Error('test: no signed-in session');
    return session;
  },
});
