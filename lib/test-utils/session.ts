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
type TestSession = { id: string; userId: string };

const state: { current: TestSession | null } = { current: null };

export const signInTestSession = (
  userId: string,
  sessionId = `${userId}-session`
): TestSession => {
  state.current = { id: sessionId, userId };
  return state.current;
};

/** Sign in as this session and unlock it with `dek`. */
export const unlockTestSession = (
  userId: string,
  dek: Buffer,
  sessionId = `${userId}-session`
): TestSession => {
  const session = signInTestSession(userId, sessionId);
  setSessionDek(session.id, userId, dek);
  return session;
};

export const signOutTestSession = (): void => {
  state.current = null;
};

const currentAuthSession = () =>
  state.current && {
    session: state.current,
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
