import { describe, it, expect, vi, beforeEach } from 'vitest';

const setNomarket = vi.fn();
const refreshUserForDisplay = vi.fn();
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
  commodityDefinitionService: {
    setNomarket: (...a: unknown[]) => setNomarket(...a),
  },
}));
vi.mock('@/lib/prices/refreshUserForDisplay', () => ({
  refreshUserForDisplay: (...a: unknown[]) => refreshUserForDisplay(...a),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/server', () => ({
  after: (task: () => unknown) => deferred.push(task),
}));
vi.mock('server-only', () => ({}));

const input = (nomarket: boolean) => ({
  file: 'price-db.ledger',
  symbol: 'AU$',
  nomarket,
});

beforeEach(() => {
  setNomarket.mockReset();
  refreshUserForDisplay.mockReset();
  deferred.length = 0;
});

describe('setNomarketAction', () => {
  it('fetches the rate once the response is sent when nomarket is unticked', async () => {
    setNomarket.mockResolvedValue({ ok: true });
    const { setNomarketAction } = await import('./setNomarket');
    expect(await setNomarketAction(input(false))).toEqual({ ok: true });
    expect(refreshUserForDisplay).not.toHaveBeenCalled();
    expect(deferred).toHaveLength(1);
    await Promise.all(deferred.map((task) => task()));
    expect(refreshUserForDisplay).toHaveBeenCalledWith('roo');
  });

  it('fetches nothing when nomarket is ticked', async () => {
    setNomarket.mockResolvedValue({ ok: true });
    const { setNomarketAction } = await import('./setNomarket');
    expect(await setNomarketAction(input(true))).toEqual({ ok: true });
    expect(deferred).toEqual([]);
  });

  it('fetches nothing when the change is refused', async () => {
    setNomarket.mockResolvedValue({ ok: false, message: 'Ledger rejected' });
    const { setNomarketAction } = await import('./setNomarket');
    expect((await setNomarketAction(input(false))).ok).toBe(false);
    expect(deferred).toEqual([]);
  });
});
