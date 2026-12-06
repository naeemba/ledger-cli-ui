import { randomBytes } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import {
  __resetSessionKeysForTest,
  hasSessionDek,
} from '@/lib/crypto/sessionKeys';
import {
  signInTestSession,
  signOutTestSession,
} from '@/lib/test-utils/session';

const existsMock = vi.fn();
const rateLimitMock = vi.fn();

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
vi.mock('@/lib/crypto', () => ({
  getUserCryptoRepository: () => ({ exists: existsMock }),
}));
// Mock the limiter so this file doesn't share the process-global MemoryStore
// window with other tests (avoids order-dependent flakiness).
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: (...args: unknown[]) => rateLimitMock(...args),
  UNLOCK: { name: 'unlock', max: 10, windowMs: 60_000 },
}));

const req = (body: unknown) =>
  new Request('http://localhost/api/crypto/unlock', {
    method: 'POST',
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];

beforeEach(() => {
  signInTestSession('alice', 'browser-a');
  existsMock.mockResolvedValue(true);
  rateLimitMock.mockReturnValue({
    allowed: true,
    resetAt: Date.now() + 60_000,
  });
});
afterEach(() => {
  __resetSessionKeysForTest();
  signOutTestSession();
  vi.clearAllMocks();
});

describe('POST /api/crypto/unlock', () => {
  it('stores the DEK and returns 204', async () => {
    const dek = randomBytes(32).toString('base64');
    const res = await POST(req({ dek }));
    expect(res.status).toBe(204);
    expect(await hasSessionDek('alice')).toBe(true);
  });

  it('unlocks only the session that sent it', async () => {
    await POST(req({ dek: randomBytes(32).toString('base64') }));
    signInTestSession('alice', 'browser-b');
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('returns 409 when encryption is not set up', async () => {
    existsMock.mockResolvedValue(false);
    const res = await POST(req({ dek: randomBytes(32).toString('base64') }));
    expect(res.status).toBe(409);
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('returns 400 on a malformed DEK', async () => {
    const res = await POST(req({ dek: 'too-short' }));
    expect(res.status).toBe(400);
    expect(await hasSessionDek('alice')).toBe(false);
  });

  it('returns 429 with a Retry-After header when rate-limited', async () => {
    rateLimitMock.mockReturnValue({
      allowed: false,
      resetAt: Date.now() + 30_000,
    });
    const dek = randomBytes(32).toString('base64');
    const res = await POST(req({ dek }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(await hasSessionDek('alice')).toBe(false);
  });
});
