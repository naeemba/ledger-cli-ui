import { beforeEach, describe, expect, it, vi } from 'vitest';

const { list, allowed } = vi.hoisted(() => ({
  list: vi.fn(),
  allowed: { value: true },
}));
vi.mock('@/lib/commodities', () => ({
  commodityDefinitionService: { list },
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: allowed.value }),
  READ: 'read',
}));

const { listDeclaredDecimalsAction } = await import('./listDeclaredDecimals');

describe('listDeclaredDecimalsAction', () => {
  beforeEach(() => {
    allowed.value = true;
  });

  it('keys each format by symbol and alias, skipping rows with none', async () => {
    list.mockResolvedValue([
      { symbol: 'BTC', aliases: ['XBT'], decimalPlaces: 8 },
      { symbol: 'USD', aliases: [], decimalPlaces: null },
    ]);
    expect(await listDeclaredDecimalsAction()).toEqual({ BTC: 8, XBT: 8 });
  });

  it('returns null when rate limited, so the caller does not cache it', async () => {
    allowed.value = false;
    expect(await listDeclaredDecimalsAction()).toBeNull();
  });
});
