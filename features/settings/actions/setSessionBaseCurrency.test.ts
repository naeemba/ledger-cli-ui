import { describe, it, expect, vi, beforeEach } from 'vitest';

const cookieSet = vi.fn();
const revalidatePath = vi.fn();
const priceDisplayCurrency = vi.fn();
const getOptionalUser = vi.fn();
const rateLimit = vi.fn();

vi.mock('next/headers', () => ({
  cookies: async () => ({ set: cookieSet }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: (...a: unknown[]) => revalidatePath(...a),
}));

vi.mock('@/lib/prices', () => ({
  priceService: {
    priceDisplayCurrency: (...a: unknown[]) => priceDisplayCurrency(...a),
  },
}));

vi.mock('@/lib/auth/require-user', () => ({
  getOptionalUser: () => getOptionalUser(),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => rateLimit(),
  WRITE: { name: 'write' },
}));

vi.mock('@/lib/settings', () => ({
  baseCurrencySchema: {
    safeParse: (v: unknown) =>
      typeof v === 'string' && v.trim().length > 0
        ? { success: true, data: v.trim() }
        : { success: false, error: new Error('bad') },
  },
  COOKIE_NAME: 'baseCurrency',
}));

beforeEach(() => {
  cookieSet.mockReset();
  revalidatePath.mockReset();
  priceDisplayCurrency.mockReset();
  getOptionalUser.mockReset().mockResolvedValue({ id: 'alice' });
  rateLimit.mockReset().mockReturnValue({ allowed: true });
});

describe('setSessionBaseCurrencyAction', () => {
  it('writes a long-lived lax cookie and revalidates', async () => {
    const { setSessionBaseCurrencyAction } =
      await import('./setSessionBaseCurrency');
    const result = await setSessionBaseCurrencyAction('EUR');
    expect(result).toEqual({ ok: true });
    expect(cookieSet).toHaveBeenCalledWith(
      'baseCurrency',
      'EUR',
      expect.objectContaining({
        maxAge: 60 * 60 * 24 * 365,
        sameSite: 'lax',
        path: '/',
      })
    );
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(priceDisplayCurrency).toHaveBeenCalledWith('alice', 'EUR');
  });

  it('switches without a price fetch when over the rate limit', async () => {
    rateLimit.mockReturnValue({ allowed: false });
    const { setSessionBaseCurrencyAction } =
      await import('./setSessionBaseCurrency');
    const result = await setSessionBaseCurrencyAction('EUR');
    expect(result).toEqual({ ok: true });
    expect(cookieSet).toHaveBeenCalled();
    expect(priceDisplayCurrency).not.toHaveBeenCalled();
  });

  it('rejects an invalid value without writing the cookie', async () => {
    vi.resetModules();
    const { setSessionBaseCurrencyAction } =
      await import('./setSessionBaseCurrency');
    const result = await setSessionBaseCurrencyAction('');
    expect(result.ok).toBe(false);
    expect(cookieSet).not.toHaveBeenCalled();
  });
});
