import { describe, it, expect, vi, beforeEach } from 'vitest';

const create = vi.fn();
const refreshUser = vi.fn();

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'roo' }),
}));
vi.mock('@/lib/audit', () => ({
  auditService: { record: async () => {} },
  auditRequestMeta: async () => ({}),
}));
vi.mock('@/lib/commodities', () => ({
  commodityDefinitionService: { create: (...a: unknown[]) => create(...a) },
}));
vi.mock('@/lib/prices', () => ({
  priceService: { refreshUser: (...a: unknown[]) => refreshUser(...a) },
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'EUR' }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('server-only', () => ({}));

const input = { symbol: 'AU$', aliases: ['AUD'], decimalPlaces: null };

beforeEach(() => {
  create.mockReset();
  refreshUser.mockReset();
});

describe('createCommodityAction', () => {
  it('prices the new alias and rebuilds the price file after a save', async () => {
    create.mockResolvedValue({ ok: true });
    const { createCommodityAction } = await import('./createCommodity');
    expect(await createCommodityAction(input)).toEqual({ ok: true });
    expect(refreshUser).toHaveBeenCalledWith('roo', 'EUR');
  });

  it('leaves prices alone when ledger refuses the definition', async () => {
    create.mockResolvedValue({ ok: false, message: 'Ledger rejected' });
    const { createCommodityAction } = await import('./createCommodity');
    expect((await createCommodityAction(input)).ok).toBe(false);
    expect(refreshUser).not.toHaveBeenCalled();
  });
});
