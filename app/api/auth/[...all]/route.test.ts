import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { dropEndedSessionKeys } from '@/lib/crypto/endedSessions';
import {
  signInTestSession,
  signOutTestSession,
} from '@/lib/test-utils/session';

const { postMock } = vi.hoisted(() => ({
  postMock: vi.fn(async () => new Response('ok')),
}));
vi.mock('@naeemba/next-starter/auth-route', () => ({
  createAuthRoute: () => ({ GET: vi.fn(), POST: postMock }),
}));
vi.mock('@/lib/auth', () => ({ auth: {} }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
vi.mock('@/lib/crypto/endedSessions', () => ({
  dropEndedSessionKeys: vi.fn(),
}));

const post = (path: string) =>
  POST(new Request(`http://localhost${path}`, { method: 'POST' }));

beforeEach(() => {
  vi.clearAllMocks();
  signOutTestSession();
});

describe('POST /api/auth/[...all]', () => {
  it.each([
    '/api/auth/sign-out',
    '/api/auth/revoke-session',
    '/api/auth/revoke-sessions',
    '/api/auth/revoke-other-sessions',
  ])('drops the ended sessions’ keys after %s', async (path) => {
    signInTestSession('alice');
    expect((await post(path)).status).toBe(200);
    expect(postMock).toHaveBeenCalledOnce();
    expect(dropEndedSessionKeys).toHaveBeenCalledWith('alice', {});
    expect(postMock.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(dropEndedSessionKeys).mock.invocationCallOrder[0]
    );
  });

  it('leaves the keys alone on a sign-in', async () => {
    signInTestSession('alice');
    await post('/api/auth/sign-in/magic-link');
    expect(postMock).toHaveBeenCalledOnce();
    expect(dropEndedSessionKeys).not.toHaveBeenCalled();
  });

  it('drops nothing when no one was signed in', async () => {
    await post('/api/auth/sign-out');
    expect(postMock).toHaveBeenCalledOnce();
    expect(dropEndedSessionKeys).not.toHaveBeenCalled();
  });
});
