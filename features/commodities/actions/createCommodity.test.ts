import { describe, it, expect, vi, beforeEach } from 'vitest';

const create = vi.fn();
const refreshUser = vi.fn();
/** Work handed to `after()`, run by the test once the action has returned. */
const deferred: Array<() => unknown> = [];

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
vi.mock('next/server', () => ({
  after: (task: () => unknown) => deferred.push(task),
}));
vi.mock('server-only', () => ({}));

const input = { symbol: 'AU$', aliases: ['AUD'], decimalPlaces: null };

beforeEach(() => {
  create.mockReset();
  refreshUser.mockReset();
  deferred.length = 0;
});

describe('createCommodityAction', () => {
  it('prices the new alias once the response is sent, not before', async () => {
    create.mockResolvedValue({ ok: true });
    const { createCommodityAction } = await import('./createCommodity');
    expect(await createCommodityAction(input)).toEqual({ ok: true });
    expect(refreshUser).not.toHaveBeenCalled();
    await Promise.all(deferred.map((task) => task()));
    expect(refreshUser).toHaveBeenCalledWith('roo', 'EUR');
  });

  it('leaves prices alone when ledger refuses the definition', async () => {
    create.mockResolvedValue({ ok: false, message: 'Ledger rejected' });
    const { createCommodityAction } = await import('./createCommodity');
    expect((await createCommodityAction(input)).ok).toBe(false);
    expect(deferred).toEqual([]);
  });
});
